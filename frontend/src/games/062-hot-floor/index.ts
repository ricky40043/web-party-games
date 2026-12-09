import * as THREE from 'three'
import {
  defineGame,
  draw,
  physics,
  three,
  type Canvas2D,
  type ControllerState,
  type GameContext,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import { HotFloorLogic, SURVIVOR_BONUS, tileIndexAt, tileRect, type StepEvent, type WavePhase } from './logic'
import { buildHotFloorScene, toWorldX, toWorldZ, type HotFloorSceneRefs } from './scene3d'

const PODIUM_SEC = 3.0
const SEND_THROTTLE_SEC = 0.4
const MAX_SPEED = 560 // 與 logic.step 的 steer 上限一致（只用於動畫速度）
const FLY_LIFE = 1.4

interface FlyOut {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  spin: number
  age: number
}

class HotFloorGame implements MiniGame {
  private logic!: HotFloorLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: HotFloorSceneRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D
  private stick = new physics.StickState()

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null
  private podiumEnded = false
  private animTime = 0
  private shake = 0

  private flyOuts = new Map<string, FlyOut>()
  private lastSent = new Map<string, number>()
  private lastScoreText = new Map<string, string>()
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new HotFloorLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.survivorBonus,
    )

    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x38bdf8,
      skyBottom: 0xfde7c8,
      fogColor: 0xfde7c8,
      fogNear: 70,
      fogFar: 200,
      fov: 42,
    })

    this.scene3d = buildHotFloorScene(
      this.ctx.players.map((p) => p.id),
      this.ctx.players.map((p) => p.hex),
      this.ctx.random,
    )
    this.engine.scene.add(this.scene3d.root)
    this.engine.sun.position.set(16, 34, 20)
    this.engine.sun.target.position.copy(this.scene3d.center)

    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const ps = this.logic.playerMap.get(p.id)!
      ch.root.position.set(toWorldX(ps.body.x), 0.2, toWorldZ(ps.body.y))
      ch.setFacing(0)
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
    })
    this.syncFootRings()

    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    this.camPos.copy(this.scene3d.introCamPos)
    this.camLook.copy(this.scene3d.introCamLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
    this.scene3d.syncTiles(this.logic.tiles, 1, 0)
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
      this.scene3d.update(dt, this.preTime, this.logic.tiles)
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  private phasePrompt(phase: WavePhase, wave: number): string {
    if (phase === 'warn') return `⚠️ 第 ${wave} 波預警！快衝去安全地板！`
    if (phase === 'lava') return `🔥 熔岩噴發！小心別被撞下去！`
    return wave === 0 ? '🔥 用搖桿移動，避開滾燙熔岩地板！' : `😌 第 ${wave} 波過關！準備下一波…`
  }

  private sendPlayerState(id: string, state: ControllerState, force = false) {
    const now = this.logic.now
    if (!force && now - (this.lastSent.get(id) ?? -1) < SEND_THROTTLE_SEC) return
    this.lastSent.set(id, now)
    this.ctx.sendToPlayers(state, [id])
  }

  private broadcastPhase(phase: WavePhase, wave: number) {
    const prompt = this.phasePrompt(phase, wave)
    const aliveIds = this.logic.alivePlayers.map((p) => p.id)
    if (aliveIds.length === 0) return
    const now = this.logic.now
    for (const id of aliveIds) this.lastSent.set(id, now)
    this.ctx.sendToPlayers({ prompt, locked: false }, aliveIds)
  }

  start() {
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(140)
    const prompt = this.phasePrompt('rest', 0)
    this.ctx.sendToPlayers({ prompt, locked: false, score: '0.0 秒' })
    for (const p of this.ctx.players) {
      this.lastSent.set(p.id, 0)
      this.lastScoreText.set(p.id, '0.0 秒')
    }
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'axis' || this.podiumStartAt !== null) return
    const d = input.inputData ?? {}
    this.stick.set(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
  }

  private spawnEliminationFx(playerId: string, x: number, y: number) {
    const wx = toWorldX(x)
    const wz = toWorldZ(y)
    // 被燙飛：往場外方向彈飛＋旋轉
    const dir = wx < 0 ? -1 : 1
    this.flyOuts.set(playerId, {
      x: wx,
      y: 0.2,
      z: wz,
      vx: dir * (4 + this.ctx.random() * 3),
      vy: 11 + this.ctx.random() * 3,
      vz: (this.ctx.random() - 0.5) * 4,
      spin: dir * (7 + this.ctx.random() * 5),
      age: 0,
    })
    this.particles.spawnSparks(wx, 0.8, wz, 0xff6a00, 14)
    this.particles.spawnSparks(wx, 0.8, wz, 0xffd633, 8)
    this.scene3d.steamBurst(wx, wz, 14)
    this.shake = Math.min(0.5, this.shake + 0.32)
  }

  private handleEvents(events: StepEvent[]) {
    for (const ev of events) {
      if (ev.type === 'phase' && ev.phase) {
        const wave = ev.wave ?? this.logic.wave
        if (ev.phase === 'warn') {
          this.ctx.audio.beep(660, 0.08, 'triangle', 0.16)
        } else if (ev.phase === 'lava') {
          this.ctx.audio.whoosh()
          this.shake = Math.max(this.shake, 0.2)
          // 熔岩噴發瞬間每格噴一團熱氣
          for (const idx of this.logic.lavaTiles) {
            const c = this.scene3d.tileCenter(idx)
            this.scene3d.steamBurst(c.x, c.z, 3)
          }
        } else {
          this.ctx.audio.success()
        }
        this.broadcastPhase(ev.phase, wave)
      } else if (ev.type === 'eliminated' && ev.playerId) {
        this.ctx.audio.fail()
        this.spawnEliminationFx(ev.playerId, ev.x ?? 960, ev.y ?? 590)
        const sec = this.logic.survivalSeconds(ev.playerId)
        const scoreText = `${sec.toFixed(1)} 秒`
        this.lastScoreText.set(ev.playerId, scoreText)
        this.sendPlayerState(ev.playerId, { prompt: '🔥 你被燙飛淘汰了！觀戰中…', locked: true, score: scoreText }, true)
      } else if (ev.type === 'bump' && ev.x !== undefined && ev.y !== undefined) {
        this.particles.spawnSparks(toWorldX(ev.x), 0.9, toWorldZ(ev.y), 0xffffff, 5)
        this.ctx.audio.beep(260, 0.04, 'sine', 0.1)
      }
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.max(0, Math.min(dt, 0.05))
    this.animTime += safeDt

    if (this.started && this.podiumStartAt === null) {
      if (!this.logic.finished) {
        const events = this.logic.step(Math.min(dt, 0.1), now, (id) => this.stick.get(id))
        this.handleEvents(events)

        for (const p of this.logic.alivePlayers) {
          const text = `${this.logic.survivalSeconds(p.id).toFixed(1)} 秒`
          if (text !== this.lastScoreText.get(p.id) && now - (this.lastSent.get(p.id) ?? -1) >= 0.5) {
            this.lastScoreText.set(p.id, text)
            this.sendPlayerState(p.id, { score: text })
          }
        }
      }

      if (this.logic.finished) {
        this.enterPodium(now)
      } else {
        const warnRatio =
          this.logic.phase === 'warn' && this.logic.phaseDuration > 0
            ? Math.max(0, Math.min(1, this.logic.phaseRemaining / this.logic.phaseDuration))
            : 1
        this.scene3d.syncTiles(this.logic.tiles, warnRatio, this.animTime)
        this.syncCharacters(safeDt)
        this.syncFootRings()
        this.scene3d.update(safeDt, this.animTime, this.logic.tiles)
        this.particles.update(safeDt)
        this.updatePlayCamera(safeDt)
      }
    } else if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.scene3d.update(safeDt, this.animTime, this.logic.tiles)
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
        players: this.logic.players.map(({ body: { x, y }, alive }) => alive ? { x, y } : null),
        safe: this.logic.tiles.flatMap((tile, index) => {
          if (tile !== 'safe') return []
          const { cx: x, cy: y } = tileRect(index)
          return [{ x, y }]
        }),
      })
    }
    this.engine.render()
    this.renderHud()
  }

  private syncCharacters(dt: number) {
    for (const ps of this.logic.players) {
      const ch = this.chars.get(ps.id)
      if (!ch) continue
      if (ps.alive) {
        // 腳底 = 邏輯判定點（格子判定看玩家中心落在哪一格）
        ch.root.position.set(toWorldX(ps.body.x), 0.2, toWorldZ(ps.body.y))
        const sp = Math.hypot(ps.body.vx, ps.body.vy)
        const onWarn = this.logic.tiles[tileIndexAt(ps.body.x, ps.body.y)] === 'warn'
        if (sp > 40) {
          ch.setFacing(Math.atan2(ps.body.vx, ps.body.vy))
          ch.setAnimation('run', 0.7 + (sp / MAX_SPEED) * 1.1)
        } else {
          ch.setAnimation(onWarn ? 'hit' : 'idle', 1)
        }
        ch.update(dt)
        continue
      }
      const f = this.flyOuts.get(ps.id)
      if (!f) {
        ch.root.visible = false
        continue
      }
      f.age += dt
      f.vy -= 22 * dt
      f.x += f.vx * dt
      f.y += f.vy * dt
      f.z += f.vz * dt
      ch.root.position.set(f.x, f.y, f.z)
      ch.root.rotation.z += f.spin * dt
      ch.setAnimation('fall', 1.4)
      ch.root.visible = f.age < FLY_LIFE
      ch.update(dt)
    }
  }

  private syncFootRings() {
    this.scene3d.footRings.forEach((ring, id) => {
      const ps = this.logic.playerMap.get(id)
      if (!ps || !ps.alive || this.podiumStartAt !== null) {
        ring.mesh.visible = false
        return
      }
      ring.mesh.visible = true
      ring.mesh.position.set(toWorldX(ps.body.x), 0.215, toWorldZ(ps.body.y))
      const onWarn = this.logic.tiles[tileIndexAt(ps.body.x, ps.body.y)] === 'warn'
      if (onWarn) {
        const pulse = 0.5 + 0.5 * Math.sin(this.animTime * 22)
        ring.mat.color.setHex(0xff2a1a)
        ring.mesh.scale.setScalar(1.15 + pulse * 0.25)
        ring.mat.opacity = 0.95
      } else {
        ring.mat.color.copy(ring.base)
        ring.mesh.scale.setScalar(1)
        ring.mat.opacity = 0.8
      }
    })
  }

  private enterPodium(now: number) {
    if (this.podiumStartAt !== null) return
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 結束！看大螢幕頒獎典禮', locked: true })
    this.syncFootRings()
    this.chars.forEach((ch) => {
      ch.root.visible = true
      ch.root.rotation.set(0, 0, 0)
    })
    this.scene3d.podium.placeCharacters(this.currentRanks(), this.chars, this.particles)
    const o = this.scene3d.podium.group.position
    this.engine.sun.position.set(o.x + 16, 30, o.z + 18)
    this.engine.sun.target.position.copy(o)
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.4)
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
    this.shake = Math.max(0, this.shake - dt * 1.2)
    const sx = this.shake > 0.01 ? Math.sin(this.animTime * 90) * this.shake : 0
    const sy = this.shake > 0.01 ? Math.cos(this.animTime * 113) * this.shake : 0
    this.engine.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z)
    this.engine.camera.lookAt(this.camLook)
  }

  private currentRanks(): three.RankItem[] {
    if (this.podiumStartAt !== null) {
      return three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
    }
    const stats: Record<string, string> = {}
    for (const p of this.logic.players) {
      const sec = this.logic.survivalSeconds(p.id).toFixed(1)
      stats[p.id] = p.alive ? `✅ ${sec}s` : `🔥 ${sec}s 淘汰`
    }
    return three.rankByScores(this.ctx.players, this.logic.scores(), stats)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)
    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '熱地板跳跳頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    draw.timerBar(g, Math.max(0, this.ctx.duration - this.logic.now), this.ctx.duration)

    // 左上：標題＋波次＋存活人數
    draw.roundRect(g, 24, 20, 600, 54, 27, 'rgba(42,22,52,0.8)', '#ff9e2c', 3)
    draw.text(g, '🔥 熱地板跳跳', 48, 47, 28, '#fff5e4', 'left', 900)
    const waveLabel = this.logic.wave > 0 ? `第 ${this.logic.wave} 波` : '準備開始'
    draw.text(g, waveLabel, 330, 47, 24, '#ffd66b', 'center', 800)
    draw.text(g, `存活 ${this.logic.aliveCount} / ${this.logic.players.length}`, 604, 47, 24, '#8affbe', 'right', 800)

    // 計時條下方：目前階段
    let phaseText = '😌 安全休息中'
    let phaseBg = 'rgba(15,23,42,0.72)'
    let phaseBorder = '#5eead4'
    let phaseColor = '#ccfbf1'
    if (this.logic.phase === 'warn') {
      phaseText = `⚠️ 快跑！安全格剩 ${this.logic.safeTileCount} 格`
      phaseBg = 'rgba(80,40,0,0.82)'
      phaseBorder = '#ffc12e'
      phaseColor = '#ffe484'
    } else if (this.logic.phase === 'lava') {
      phaseText = '🔥 熔岩噴發中！'
      phaseBg = 'rgba(90,10,0,0.82)'
      phaseBorder = '#ff4d4d'
      phaseColor = '#ffb3aa'
    }
    draw.roundRect(g, 700, 80, 520, 50, 25, phaseBg, phaseBorder, 3)
    draw.text(g, phaseText, 960, 106, 26, phaseColor, 'center', 800)

    // 底部規則提示（排名列上方）
    draw.roundRect(g, 560, 930, 800, 44, 22, 'rgba(15,23,42,0.6)')
    draw.text(g, `最後倖存者額外 +${this.logic.survivorBonus} 分！小心推擠別被撞進熔岩`, 960, 953, 23, 'rgba(255,235,210,0.95)', 'center', 700)

    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    if (this.started && this.podiumStartAt === null) this.ctx.audio.resumeBgm()
  }

  onPlayerDisconnected(playerId: string) {
    this.stick.clear(playerId)
  }

  onPlayerReconnected(playerId: string) {
    const ps = this.logic.playerMap.get(playerId)
    if (!ps) return
    const sec = this.logic.survivalSeconds(playerId)
    if (this.podiumStartAt !== null) {
      this.sendPlayerState(playerId, { prompt: '🏆 結束！看大螢幕頒獎典禮', locked: true, score: `${sec.toFixed(1)} 秒` }, true)
    } else if (ps.alive) {
      this.sendPlayerState(
        playerId,
        { prompt: this.phasePrompt(this.logic.phase, this.logic.wave), locked: false, score: `${sec.toFixed(1)} 秒` },
        true,
      )
    } else {
      this.sendPlayerState(playerId, { prompt: '🔥 你被燙飛淘汰了！觀戰中…', locked: true, score: `${sec.toFixed(1)} 秒` }, true)
    }
  }

  getResult() {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {
    this.destroyed = true
    this.flyOuts.clear()
    this.ctx.audio.stopBgm()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '062-hot-floor',
  thumbnail: '🔥',
  instructions: [
    '用手機搖桿在 6×4 機關地板上自由移動，大家可互相輕微推擠卡位',
    '每波會有越來越多地板先閃爍變黃橘色預警，接著變成發紅光、冒熱氣的燙地板，踩在上面會被燙飛淘汰！',
    `藍綠色是安全格。存活秒數即為分數（精確到 0.1 秒），最後唯一倖存者額外 +${SURVIVOR_BONUS}（預設） 分！`,
  ],
  controller: { type: 'joystick' },
  scoring: { unit: '分' },
  create: (ctx) => new HotFloorGame(ctx),
})
