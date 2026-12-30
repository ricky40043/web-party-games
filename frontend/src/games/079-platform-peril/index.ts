import * as THREE from 'three'
import { defineGame, draw, three, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import {
  CENTER_SAFE_TIME,
  GONE_DURATION,
  JUMP_COOLDOWN,
  JUMP_DURATION,
  PLAYER_MAX_SPEED,
  PlatformPerilLogic,
  SURVIVOR_BONUS,
  WARNING_DURATION,
} from './logic'
import {
  buildPlatformPerilScene,
  COOLDOWN_STEPS,
  LAVA_Y,
  toWorldX,
  toWorldZ,
  type PlatformPerilSceneRefs,
} from './scene3d'

const PODIUM_SEC = 5.5
const PLAYER_FALL_ANIM = 1.2
const SCORE_SYNC_INTERVAL = 0.5
const JUMP_LIFT = 2.4

class PlatformPerilGame implements MiniGame {
  private logic!: PlatformPerilLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: PlatformPerilSceneRefs
  private particles!: three.ParticleSystem
  private readonly plates = new three.LabelStack()
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D

  private started = false
  private destroyed = false
  private now = 0
  private animTime = 0
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null
  private podiumEnded = false
  private lastScoreSync = -1
  private lastWarnSound = -1
  private lastVanishSound = -1
  private lastHitSound = -1
  private lastJumpSound = -1
  private baseY = new Map<string, number>()
  private splashed = new Set<string>()
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private projV = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new PlatformPerilLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.unstablePlatforms,
    )

    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x4f8fe8,
      skyBottom: 0xffd7b0,
      fogColor: 0xffc9a0,
      fogNear: 60,
      fogFar: 180,
      fov: 42,
    })

    this.scene3d = buildPlatformPerilScene(
      this.logic.platforms,
      this.ctx.players.map((p) => p.id),
      this.ctx.players.map((p) => p.hex),
      this.ctx.random,
    )
    this.engine.scene.add(this.scene3d.root)
    this.engine.sun.position.set(16, 36, 20)
    this.engine.sun.target.position.copy(this.scene3d.center)

    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const ps = this.logic.players[i]
      ch.root.position.set(toWorldX(ps.body.x), 0, toWorldZ(ps.body.y))
      ch.setFacing(0)
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
    })

    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    this.camPos.copy(this.scene3d.introCamPos)
    this.camLook.copy(this.scene3d.introCamLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
    this.scene3d.syncPlatforms(this.logic.platforms, 0)
    this.syncCharacters(0, 0)
    this.renderScene(0)
    this.renderHud()

    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.updateIntroCamera(dt)
      this.chars.forEach((ch) => ch.update(dt))
      this.scene3d.update(dt, this.preTime)
      this.renderScene(dt)
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  private alivePrompt() {
    return '滑動搖桿移動，按「跳！」飛越平台空隙！'
  }

  start() {
    this.started = true
    this.lastScoreSync = 0
    this.ctx.audio.go()
    this.ctx.audio.startBgm(144)
    this.ctx.sendToPlayers({ prompt: this.alivePrompt(), locked: false, score: '存活中' })
  }

  onPlayerInput(input: PlayerInput) {
    if (this.podiumStartAt !== null) return
    if (input.inputType === 'axis') {
      const d = input.inputData ?? {}
      this.logic.setInput(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
      return
    }
    if (input.inputType === 'press') {
      if (!this.started || this.logic.finished) return
      const d = input.inputData ?? {}
      if (d.id && d.id !== 'a') return
      if (this.logic.triggerJump(input.playerId)) {
        const ps = this.logic.players.find((p) => p.id === input.playerId)
        if (ps) {
          const y = this.baseY.get(ps.id) ?? 0
          this.particles.spawnDust(toWorldX(ps.body.x), y, toWorldZ(ps.body.y), 3)
        }
        if (this.now - this.lastJumpSound >= 0.05) {
          this.lastJumpSound = this.now
          this.ctx.audio.beep(640, 0.08, 'sine', 0.16)
        }
      }
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))
    this.animTime += safeDt

    if (this.started && this.podiumStartAt === null) {
      const events = this.logic.step(dt, now)

      if (events.warned.length > 0 && now - this.lastWarnSound >= 0.12) {
        this.lastWarnSound = now
        this.ctx.audio.beep(520, 0.07, 'triangle', 0.14)
      }
      if (events.vanished.length > 0 && now - this.lastVanishSound >= 0.1) {
        this.lastVanishSound = now
        this.ctx.audio.whoosh()
      }
      for (const pid of events.landed) {
        const ps = this.logic.players.find((p) => p.id === pid)
        if (ps && ps.alive && ps.standingPlatformId !== null) {
          this.particles.spawnDust(toWorldX(ps.body.x), this.scene3d.platformTopY(ps.standingPlatformId), toWorldZ(ps.body.y), 3)
        }
      }
      for (const col of events.collisions) {
        if (col.impact > 75) {
          this.particles.spawnSparks(toWorldX(col.x), 0.9, toWorldZ(col.y), 0xfff59d, 5)
          if (now - this.lastHitSound >= 0.08) {
            this.lastHitSound = now
            this.ctx.audio.hit()
          }
        }
      }
      for (const pid of events.eliminated) {
        this.ctx.audio.fail()
        const ps = this.logic.players.find((p) => p.id === pid)
        const sec = ps ? this.logic.survivedSeconds(ps, now).toFixed(1) : '0.0'
        this.ctx.sendToPlayers({ prompt: '掉進岩漿！等待本局結束…', locked: true, score: `淘汰 ${sec} 秒` }, [pid])
      }

      if (!events.justFinished && now - this.lastScoreSync >= SCORE_SYNC_INTERVAL) {
        this.lastScoreSync = now
        const aliveIds = this.logic.players.filter((p) => p.alive).map((p) => p.id)
        if (aliveIds.length > 0) {
          this.ctx.sendToPlayers({ score: `存活 ${now.toFixed(1)} 秒` }, aliveIds)
        }
      }

      if (this.logic.finished) {
        this.ctx.audio.success()
        this.enterPodium(now)
      } else {
        this.scene3d.syncPlatforms(this.logic.platforms, now)
        this.syncCharacters(safeDt, now)
        this.scene3d.update(safeDt, this.animTime)
        this.particles.update(safeDt)
        this.updatePlayCamera(safeDt)
      }
    } else if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.scene3d.update(safeDt, this.animTime)
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC && !this.podiumEnded) {
        this.podiumEnded = true
        this.ctx.end()
      }
    } else {
      this.chars.forEach((ch) => ch.update(0))
    }

    if (this.ctx.stage.closest('[data-media-capture]')) {
      this.engine.canvas.dataset.previewPlatforms = JSON.stringify({
        players: this.logic.players.map(({ body: { x, y, vx, vy }, alive, standingPlatformId, jumpCooldown }) =>
          alive ? { x, y, vx, vy, standingPlatformId, jumpCooldown } : null),
        platforms: this.logic.platforms.map(({ id, x, y, w, h, state, stateTimer }) => ({ id, x, y, w, h, state, stateTimer })),
      })
    }
    this.renderScene(safeDt)
    this.renderHud()
  }

  private syncCharacters(dt: number, now: number) {
    for (const ps of this.logic.players) {
      const ch = this.chars.get(ps.id)
      const rig = this.scene3d.playerRigs.get(ps.id)
      if (!ch || !rig) continue
      const wx = toWorldX(ps.body.x)
      const wz = toWorldZ(ps.body.y)

      if (ps.alive) {
        // 腳下平台（落地判定用的同一個函式）→ 決定影子與站立高度
        const under = this.logic.findStandingPlatform(ps.body.x, ps.body.y)
        const groundY = under ? this.scene3d.platformTopY(under.id) : 0
        const prevBase = this.baseY.get(ps.id) ?? groundY
        const base = THREE.MathUtils.lerp(prevBase, groundY, Math.min(1, dt * 14 + (dt === 0 ? 1 : 0)))
        this.baseY.set(ps.id, base)
        const jumpH = this.logic.jumpHeight(ps)
        const isJumping = ps.jumpTimer > 0
        ch.root.position.set(wx, base + jumpH * JUMP_LIFT, wz)

        const sp = Math.hypot(ps.body.vx, ps.body.vy)
        if (sp > 25) ch.setFacing(Math.atan2(ps.body.vx, ps.body.vy))
        if (isJumping) ch.setAnimation('jump', 1)
        else if (sp > 40) ch.setAnimation('run', 0.7 + (sp / PLAYER_MAX_SPEED) * 1.1)
        else ch.setAnimation('idle', 1)
        ch.update(dt)

        // 識別環（站立時）＋空中落點影子＋跳躍冷卻弧
        rig.ring.visible = !isJumping
        rig.ring.position.set(wx, base + 0.02, wz)
        rig.shadow.visible = isJumping && !!under
        rig.shadow.position.set(wx, groundY + 0.025, wz)
        rig.shadow.scale.setScalar(1 - jumpH * 0.45)
        if (!isJumping && ps.jumpCooldown > 0) {
          const k = Math.round(THREE.MathUtils.clamp(ps.jumpCooldown / JUMP_COOLDOWN, 0, 1) * COOLDOWN_STEPS)
          rig.cool.visible = k > 0
          rig.cool.geometry = this.scene3d.coolGeos[k]
          rig.cool.position.set(wx, base + 0.03, wz)
        } else {
          rig.cool.visible = false
        }
        continue
      }

      // 淘汰：揮舞手腳掉進岩漿，濺起火花
      rig.ring.visible = false
      rig.shadow.visible = false
      rig.cool.visible = false
      const age = now - (ps.eliminatedAt ?? now)
      const startY = this.baseY.get(ps.id) ?? 0
      const y = startY - 0.5 * 12 * age * age
      if (y <= LAVA_Y || age > PLAYER_FALL_ANIM) {
        if (!this.splashed.has(ps.id)) {
          this.splashed.add(ps.id)
          this.particles.spawnSparks(wx, LAVA_Y + 0.4, wz, 0xff6a00, 14)
          this.particles.spawnSparks(wx, LAVA_Y + 0.4, wz, 0xffd23f, 8)
        }
        ch.root.visible = false
        continue
      }
      ch.root.visible = true
      ch.root.position.set(wx, y, wz)
      ch.setLabelVisible(age < 0.7)
      ch.setAnimation('fall', 1.3)
      ch.update(dt)
    }
  }

  private renderScene(dt: number) {
    if (this.podiumStartAt === null) {
      this.engine.camera.updateMatrixWorld()
      this.plates.update(this.engine.camera, this.chars, dt)
    }
    this.engine.render()
  }

  private enterPodium(now: number) {
    if (this.podiumStartAt !== null) return
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 結束！看大螢幕頒獎典禮', locked: true })
    this.scene3d.playerRigs.forEach((r) => {
      r.ring.visible = false
      r.shadow.visible = false
      r.cool.visible = false
    })
    this.chars.forEach((ch) => {
      ch.root.visible = true
      ch.root.rotation.set(0, 0, 0)
      ch.setLabelVisible(true)
    })
    this.chars.forEach(ch => {
      ch.zoomLabel(1)
      ch.liftLabel(0)
      ch.shiftLabel(0)
    })
    this.scene3d.podium.placeCharacters(this.currentRanks(), this.chars, this.particles)
    const o = this.scene3d.podium.group.position
    this.engine.sun.position.set(o.x + 16, 30, o.z + 18)
    this.engine.sun.target.position.copy(o)
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    this.camPos.lerpVectors(this.scene3d.introCamPos, this.scene3d.camPos, ease)
    this.camLook.lerpVectors(this.scene3d.introCamLook, this.scene3d.camLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number) {
    const k = Math.min(1, dt * 6)
    this.camPos.lerp(this.scene3d.camPos, k)
    this.camLook.lerp(this.scene3d.camLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private currentRanks(): three.RankItem[] {
    if (this.podiumStartAt !== null) {
      return three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
    }
    const scores: Record<string, number> = {}
    const stats: Record<string, string> = {}
    for (const ps of this.logic.players) {
      const sec = this.logic.survivedSeconds(ps, this.now)
      scores[ps.id] = ps.alive ? sec + SURVIVOR_BONUS : sec
      stats[ps.id] = ps.alive ? `${sec.toFixed(1)} 秒` : `🔥 ${sec.toFixed(1)} 秒`
    }
    return three.rankByScores(this.ctx.players, scores, stats)
  }

  private project(x: number, y: number, z: number) {
    this.projV.set(x, y, z).project(this.engine.camera)
    return { x: (this.projV.x + 1) * 960, y: (1 - this.projV.y) * 540, visible: this.projV.z < 1 }
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)
    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '平台危機頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

    const alive = this.logic.aliveCount()
    const total = this.logic.players.length
    const spd = this.logic.speedMultiplier(this.now).toFixed(1)
    draw.roundRect(g, 24, 20, 610, 54, 27, 'rgba(40,16,12,0.8)', '#ff9e2c', 3)
    draw.text(g, '🌋 平台危機', 48, 47, 28, '#ffffff', 'left', 900)
    draw.text(g, `存活 ${alive}/${total} 人 · 速度 ${spd}x`, 612, 47, 24, '#ffe1c2', 'right', 800)

    // 平台上的狀態標籤（投影到 3D 位置）
    for (const pl of this.logic.platforms) {
      const wx = toWorldX(pl.x)
      const wz = toWorldZ(pl.y)
      if (pl.state === 'warning') {
        const sp = this.project(wx, this.scene3d.platformTopY(pl.id) + 0.1, wz + (pl.h * 0.5) / 60)
        if (!sp.visible) continue
        const flashOn = Math.floor(this.now * 10) % 2 === 0
        const left = Math.max(0, pl.stateTimer).toFixed(1)
        draw.roundRect(g, sp.x - 96, sp.y + 4, 192, 36, 18, flashOn ? 'rgba(184,36,36,0.9)' : 'rgba(80,30,0,0.85)', '#ffffff', 2)
        draw.text(g, `⚠️ 即將消失 ${left}`, sp.x, sp.y + 22, 20, '#ffffff', 'center', 900)
      } else if (pl.state === 'gone') {
        const sp = this.project(wx, 0, wz)
        if (!sp.visible) continue
        const ratio = Math.max(0, Math.min(1, pl.stateTimer / GONE_DURATION))
        g.save()
        g.beginPath()
        g.arc(sp.x, sp.y, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - ratio))
        g.strokeStyle = 'rgba(255,255,255,0.85)'
        g.lineWidth = 5
        g.stroke()
        g.restore()
        draw.text(g, pl.stateTimer.toFixed(1), sp.x, sp.y, 18, '#ffffff', 'center', 800)
      } else if (pl.isCenter && this.started && this.now < CENTER_SAFE_TIME) {
        const sp = this.project(wx, 0, wz + (pl.h * 0.5) / 60)
        if (!sp.visible) continue
        const safeLeft = Math.ceil(CENTER_SAFE_TIME - this.now)
        draw.roundRect(g, sp.x - 90, sp.y + 4, 180, 34, 17, 'rgba(255,243,176,0.92)', '#d4a72c', 2)
        draw.text(g, `安全起跳 ${safeLeft}s`, sp.x, sp.y + 21, 20, '#8c620a', 'center', 800)
      }
    }

    if (!this.started) {
      draw.roundRect(g, 520, 380, 880, 140, 28, 'rgba(40,16,12,0.84)', '#ffd166', 5)
      draw.text(g, '🌋 平台閃爍就快跳走！', 960, 430, 44, '#fff')
      draw.text(g, `按「跳！」飛越空隙，沒踩到平台就掉進岩漿`, 960, 482, 28, '#ffd166')
    }

    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    if (this.started && this.podiumStartAt === null) this.ctx.audio.resumeBgm()
  }

  onPlayerDisconnected(playerId: string) {
    this.logic.clearInput(playerId)
  }

  onPlayerReconnected(playerId: string) {
    const ps = this.logic.players.find((p) => p.id === playerId)
    if (!ps) return
    if (this.podiumStartAt !== null) {
      this.ctx.sendToPlayers({ prompt: '🏆 結束！看大螢幕頒獎典禮', locked: true }, [playerId])
    } else if (ps.alive) {
      this.ctx.sendToPlayers({ prompt: this.alivePrompt(), locked: false, score: `存活 ${this.now.toFixed(1)} 秒` }, [playerId])
    } else {
      const sec = this.logic.survivedSeconds(ps, this.now).toFixed(1)
      this.ctx.sendToPlayers({ prompt: '掉進岩漿！等待本局結束…', locked: true, score: `淘汰 ${sec} 秒` }, [playerId])
    }
  }

  getResult() {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {
    this.destroyed = true
    this.ctx.audio.stopBgm()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '079-platform-peril',
  thumbnail: '🌋',
  instructions: [
    '9 座彩色懸浮平台在岩漿上持續滑動、升降，中央主平台初期安全起跳！',
    `滑動搖桿移動，按「跳！」躍起 ${JUMP_DURATION} 秒飛越平台空隙（冷卻 ${JUMP_COOLDOWN} 秒）`,
    `平台閃爍預警 ${WARNING_DURATION} 秒後會掉進岩漿，${GONE_DURATION} 秒後再重現；落地沒踩到平台就掉進岩漿淘汰！`,
    `存活越久越高分，最後倖存者或撐滿 50 秒額外 +${SURVIVOR_BONUS} 分`,
  ],
  controller: { type: 'joystick', actionButton: '跳！' },
  scoring: { unit: '分' },
  create: (ctx) => new PlatformPerilGame(ctx),
})
