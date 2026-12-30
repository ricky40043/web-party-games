import * as THREE from 'three'
import { defineGame, draw, three, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { COLS, CRACK_DURATION, FallingFloorLogic, PLAYER_MAX_SPEED, ROWS } from './logic'
import { buildFallingFloorScene, toWorldX, toWorldZ, type FallingFloorSceneRefs } from './scene3d'

const PODIUM_SEC = 5.5
const PLAYER_FALL_ANIM = 1.8
const SCORE_SYNC_INTERVAL = 0.5

class FallingFloorGame implements MiniGame {
  private logic!: FallingFloorLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: FallingFloorSceneRefs
  private particles!: three.ParticleSystem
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
  private lastHitSound = -1
  private lastCrackSound = -1
  private lastFallSound = -1
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new FallingFloorLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
    this.ctx.options?.survivorBonus,
    )

    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x3b9be8,
      skyBottom: 0xdff3ff,
      fogColor: 0xdff3ff,
      fogNear: 55,
      fogFar: 170,
      fov: 42,
    })

    this.scene3d = buildFallingFloorScene(this.ctx.random)
    this.engine.scene.add(this.scene3d.root)
    this.engine.sun.position.set(14, 34, 18)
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
    this.scene3d.syncTiles(this.logic.tiles, 0)
    this.engine.render()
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
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  private alivePrompt() {
    return '滑動搖桿閃避崩塌的地板，把對手卡出界！'
  }

  start() {
    this.started = true
    this.lastScoreSync = 0
    this.ctx.audio.go()
    this.ctx.audio.startBgm(136)
    this.ctx.sendToPlayers({ prompt: this.alivePrompt(), locked: false, score: '存活中' })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'axis' || this.podiumStartAt !== null) return
    const d = input.inputData ?? {}
    this.logic.setInput(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))
    this.animTime += safeDt

    if (this.started && this.podiumStartAt === null) {
      const events = this.logic.step(dt, now)

      if (events.cracked.length > 0 && now - this.lastCrackSound >= 0.06) {
        this.lastCrackSound = now
        this.ctx.audio.beep(520, 0.05, 'triangle', 0.14)
      }
      if (events.fell.length > 0 && now - this.lastFallSound >= 0.07) {
        this.lastFallSound = now
        this.ctx.audio.whoosh()
      }
      for (const idx of events.fell) {
        const t = this.logic.tiles[idx]
        const c = this.logic.tileCenter(t.col, t.row)
        this.particles.spawnDust(toWorldX(c.x), -0.2, toWorldZ(c.y), 3)
      }
      for (const col of events.collisions) {
        if (col.impact > 70) {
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
        this.ctx.sendToPlayers({ prompt: '掉下去了！等待本局結束…', locked: true, score: `淘汰 ${sec} 秒` }, [pid])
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
        this.scene3d.syncTiles(this.logic.tiles, now)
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
      this.engine.canvas.dataset.previewFloor = JSON.stringify({
        players: this.logic.players.map(({ body: { x, y }, alive }) =>
          alive ? { x, y, tile: this.logic.tileIndexAt(x, y) } : null),
        tiles: this.logic.tiles.map(({ col, row, state, crackTimer }) => ({
          col, row, state, crackTimer, ...this.logic.tileCenter(col, row),
        })),
      })
    }
    this.engine.render()
    this.renderHud()
  }

  private syncCharacters(dt: number, now: number) {
    for (const ps of this.logic.players) {
      const ch = this.chars.get(ps.id)
      if (!ch) continue
      const wx = toWorldX(ps.body.x)
      const wz = toWorldZ(ps.body.y)
      if (ps.alive) {
        // 腳底 = 邏輯判定點（踩到哪一格就看玩家中心）
        ch.root.position.set(wx, 0, wz)
        const sp = Math.hypot(ps.body.vx, ps.body.vy)
        if (sp > 30) {
          ch.setFacing(Math.atan2(ps.body.vx, ps.body.vy))
          ch.setAnimation('run', 0.7 + (sp / PLAYER_MAX_SPEED) * 1.1)
        } else {
          ch.setAnimation('idle', 1)
        }
        ch.update(dt)
        continue
      }
      // 墜落：手腳亂揮、翻滾著掉進雲海
      const age = now - (ps.eliminatedAt ?? now)
      if (age > PLAYER_FALL_ANIM) {
        ch.root.visible = false
        continue
      }
      ch.root.visible = true
      ch.root.position.set(wx, -0.5 * 16 * age * age, wz)
      ch.root.rotation.x = age * 2.4
      ch.root.scale.setScalar(Math.max(0.25, 1 - age * 0.35))
      ch.setLabelVisible(age < 0.8)
      ch.setAnimation('fall', 1.2)
      ch.update(dt)
    }
  }

  private enterPodium(now: number) {
    if (this.podiumStartAt !== null) return
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 結束！看大螢幕頒獎典禮', locked: true })
    this.chars.forEach((ch) => {
      ch.root.visible = true
      ch.root.rotation.set(0, 0, 0)
      ch.root.scale.setScalar(1)
    })
    this.scene3d.podium.placeCharacters(this.currentRanks(), this.chars, this.particles)
    const o = this.scene3d.podium.group.position
    this.engine.sun.position.set(o.x + 16, 30, o.z + 18)
    this.engine.sun.target.position.copy(o)
  }

  private updateIntroCamera(dt: number) {
    // 開場從地磚下方仰望雲端，再拉到俯瞰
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
      scores[ps.id] = ps.alive ? sec + this.logic.survivorBonus : sec
      stats[ps.id] = ps.alive ? `${sec.toFixed(1)} 秒` : `💀 ${sec.toFixed(1)} 秒`
    }
    return three.rankByScores(this.ctx.players, scores, stats)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)
    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '消失的地板頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

    // 左上：標題＋存活人數＋剩餘格數
    const alive = this.logic.aliveCount()
    const total = this.logic.players.length
    const tilesLeft = this.logic.intactAndCrackingCount()
    draw.roundRect(g, 24, 20, 610, 54, 27, 'rgba(20,32,60,0.78)', '#ffffff', 3)
    draw.text(g, '🕳️ 消失的地板', 48, 47, 28, '#ffffff', 'left', 900)
    draw.text(g, `存活 ${alive}/${total} 人 · 剩 ${tilesLeft} 格`, 612, 47, 24, '#bfe6ff', 'right', 800)

    if (!this.started) {
      draw.roundRect(g, 540, 420, 840, 140, 28, 'rgba(20,32,60,0.84)', '#ffe066', 5)
      draw.text(g, `🕳️ 踩過的地磚 ${CRACK_DURATION} 秒後就會掉下去！`, 960, 472, 40, '#fff')
      draw.text(g, `踩空或走出邊界就墜落；撐到最後額外 +${this.logic.survivorBonus} 分`, 960, 524, 28, '#ffe066')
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
      this.ctx.sendToPlayers({ prompt: '掉下去了！等待本局結束…', locked: true, score: `淘汰 ${sec} 秒` }, [playerId])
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
  gameId: '063-falling-floor',
  thumbnail: '🕳️',
  instructions: ({ survivorBonus }) => [
    `大家共用 ${COLS}×${ROWS} 塊懸空地磚，用搖桿移動並卡位搶地盤！`,
    `踩上完整地磚就會開始晃動變紅，${CRACK_DURATION} 秒後旋轉掉進雲海，停在原地必掉無疑`,
    `踩空或跑出邊界即墜落淘汰！存活越久分數越高，最後站著或撐到結束${survivorBonus === undefined ? '另有加分' : survivorBonus ? `額外 +${survivorBonus} 分` : '沒有額外加分'}`,
  ],
  controller: { type: 'joystick' },
  scoring: { unit: '分' },
  create: (ctx) => new FallingFloorGame(ctx),
})
