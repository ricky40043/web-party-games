import * as THREE from 'three'
import {
  defineGame,
  draw,
  three,
  type Canvas2D,
  type GameContext,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import {
  BurningBridgeLogic,
  COLS,
  EDGE_WARN_DURATION,
  ROWS,
  SPARK_WARN_DURATION,
  type Plank,
} from './logic'
import {
  CANYON_FLOOR_Y,
  PLANK_TOP,
  buildBurningBridgeScene,
  toWorldX,
  toWorldZ,
  type BurningBridgeSceneRefs,
} from './scene3d'

const SCORE_SYNC_INTERVAL = 0.5
const PODIUM_SEC = 5.5
const END_HOLD_SEC = 1.2
/** 燒斷的木板往下掉的演出時間 */
const PLANK_FALL_SEC = 1.6
/** 掉落的角色演出時間（之後隱藏，頒獎時再出現） */
const PLAYER_FALL_SEC = 1.6

const CHAR_COLOR = new THREE.Color(0x2b1d16)
const ORANGE = new THREE.Color(0xff8c2a)
const RED = new THREE.Color(0xe03131)

interface FallState {
  x: number
  z: number
  vx: number
  vz: number
  y: number
  vy: number
  age: number
}

class BurningBridgeGame implements MiniGame {
  private logic!: BurningBridgeLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: BurningBridgeSceneRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private facing = new Map<string, number>()
  private falls = new Map<string, FallState>()
  private hud!: Canvas2D

  private started = false
  private destroyed = false
  private now = 0
  private animTime = 0
  private preTime = 0
  private preLastMs = 0
  private endedAt: number | null = null
  private podiumStartAt: number | null = null
  private endCalled = false
  private shake = 0
  private flameAcc = 0

  private lastScoreSync = -1
  private lastHitSound = -1
  private lastWarnSound = -1
  private lastBurnSound = -1

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private tmpV = new THREE.Vector3()
  private tmpC = new THREE.Color()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new BurningBridgeLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.survivorBonus,
    )

    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x4dabf7,
      skyBottom: 0xfff4e6,
      fogColor: 0xffe8cc,
      fogNear: 60,
      fogFar: 180,
      fov: 42,
    })
    this.scene3d = buildBurningBridgeScene(this.ctx.random)
    this.engine.scene.add(this.scene3d.root)
    this.engine.sun.position.set(14, 34, 18)
    this.engine.sun.target.position.set(0, 0, 0)

    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const ps = this.logic.players[i]
      if (ps) {
        ch.root.position.set(toWorldX(ps.body.x), PLANK_TOP, toWorldZ(ps.body.y))
      }
      ch.setFacing(0)
      this.facing.set(p.id, 0)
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
    this.engine.render()
    this.renderHud()

    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.animTime += dt
      this.scene3d.updateAmbient(dt, this.preTime)
      this.emitFlames(dt)
      this.scene3d.flames.update(dt)
      this.updateIntroCamera(dt)
      this.chars.forEach((ch) => ch.update(dt))
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  private alivePrompt() {
    return '滑動搖桿搶佔安全木板，閃避蔓延火焰與破洞！'
  }

  start() {
    this.started = true
    this.lastScoreSync = 0
    this.ctx.audio.go()
    this.ctx.audio.startBgm(120)
    this.ctx.sendToPlayers({ prompt: this.alivePrompt(), locked: false, score: '存活中' })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'axis') return
    const d = input.inputData ?? {}
    this.logic.setInput(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
  }

  update(dt: number, now: number) {
    this.now = now
    const fxDt = Math.min(0.05, Math.max(0, dt))
    this.animTime += fxDt

    if (this.started && !this.logic.finished) {
      const events = this.logic.step(dt, now)

      if ((events.edgeWaveTriggered.length > 0 || events.sparkIgnited.length > 0) && now - this.lastWarnSound >= 0.12) {
        this.lastWarnSound = now
        this.ctx.audio.beep(events.edgeWaveTriggered.length > 0 ? 340 : 560, 0.08, 'sawtooth', 0.12)
      }
      for (const pl of events.sparkIgnited) {
        const rig = this.scene3d.planks[pl.row * COLS + pl.col]
        if (rig) this.particles.spawnSparks(rig.x, PLANK_TOP + 0.4, rig.z, 0xffa94d, 6)
      }
      if (events.burned.length > 0 && now - this.lastBurnSound >= 0.08) {
        this.lastBurnSound = now
        this.ctx.audio.whoosh()
      }
      for (const col of events.collisions) {
        if (col.impact > 65) {
          this.particles.spawnSparks(toWorldX(col.x), 1.0, toWorldZ(col.y), 0xfff59d, 5)
          if (now - this.lastHitSound >= 0.08) {
            this.lastHitSound = now
            this.ctx.audio.hit()
          }
        }
      }
      for (const pid of events.eliminated) {
        this.ctx.audio.fail()
        const ps = this.logic.players.find((p) => p.id === pid)
        if (ps) {
          const x = toWorldX(ps.body.x)
          const z = toWorldZ(ps.body.y)
          this.falls.set(pid, {
            x,
            z,
            vx: ps.body.vx / 64,
            vz: ps.body.vy / 64,
            y: PLANK_TOP,
            vy: 2.5,
            age: 0,
          })
          this.particles.spawnDust(x, PLANK_TOP, z, 5)
          this.shake = Math.max(this.shake, 0.35)
        }
        const sec = ps ? this.logic.survivedSeconds(ps, now).toFixed(1) : '0.0'
        this.ctx.sendToPlayers({ prompt: '掉進深谷了！等待本局結束…', locked: true, score: `淘汰 ${sec} 秒` }, [pid])
      }

      if (!events.justFinished && now - this.lastScoreSync >= SCORE_SYNC_INTERVAL) {
        this.lastScoreSync = now
        const aliveIds = this.logic.players.filter((p) => p.alive).map((p) => p.id)
        if (aliveIds.length > 0) {
          this.ctx.sendToPlayers({ score: `存活 ${now.toFixed(1)} 秒` }, aliveIds)
        }
      }
      if (events.justFinished) this.ctx.audio.success()
    }

    if (this.started && this.logic.finished && this.endedAt === null) this.endedAt = now
    if (this.endedAt !== null && this.podiumStartAt === null && now - this.endedAt >= END_HOLD_SEC) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.updateAmbient(fxDt, now)
      this.scene3d.podium.updateCamera(this.engine.camera, fxDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(fxDt))
      this.particles.update(fxDt)
      if (elapsed >= PODIUM_SEC && !this.endCalled) {
        this.endCalled = true
        this.ctx.end()
      }
    } else if (this.started) {
      this.syncPlanks()
      this.emitFlames(fxDt)
      this.scene3d.flames.update(fxDt)
      this.syncCharacters(fxDt)
      this.scene3d.updateAmbient(fxDt, now)
      this.updatePlayCamera(fxDt)
      this.particles.update(fxDt)
    } else {
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private warnProgress(pl: Plank) {
    const total = pl.warnDuration || (pl.warnSource === 'edge' ? EDGE_WARN_DURATION : SPARK_WARN_DURATION)
    return Math.max(0, Math.min(1, 1 - pl.warnTimer / total))
  }

  /** 木板：完好 → 預警（變橘、變紅、焦黑、抖動）→ 燒斷往深谷掉落 */
  private syncPlanks() {
    const L = this.logic
    for (let i = 0; i < L.planks.length; i++) {
      const pl = L.planks[i]
      const rig = this.scene3d.planks[i]
      if (!rig) continue
      if (pl.state === 'intact') {
        rig.mesh.visible = true
        rig.mesh.position.set(rig.x, 0, rig.z)
        rig.mesh.rotation.set(0, 0, 0)
        rig.mat.color.copy(rig.baseColor)
        rig.mat.emissive.setHex(0x000000)
      } else if (pl.state === 'warning') {
        const p = this.warnProgress(pl)
        const amp = 0.02 + p * 0.06
        const ph = this.animTime * (36 + p * 26) + pl.col * 2.9 + pl.row * 4.3
        rig.mesh.visible = true
        rig.mesh.position.set(rig.x + Math.sin(ph) * amp, Math.abs(Math.cos(ph * 1.3)) * amp * 0.6, rig.z + Math.cos(ph) * amp)
        rig.mesh.rotation.set(Math.sin(ph * 0.7) * p * 0.05, 0, Math.cos(ph * 0.9) * p * 0.05)
        // 顏色：原木 → 橘 → 紅 → 焦黑
        if (p < 0.45) this.tmpC.copy(rig.baseColor).lerp(ORANGE, p / 0.45)
        else if (p < 0.75) this.tmpC.copy(ORANGE).lerp(RED, (p - 0.45) / 0.3)
        else this.tmpC.copy(RED).lerp(CHAR_COLOR, (p - 0.75) / 0.25)
        rig.mat.color.copy(this.tmpC)
        const blink = 0.5 + 0.5 * Math.sin(this.animTime * (14 + p * 16))
        rig.mat.emissive.setRGB(0.55 * (0.4 + 0.6 * blink) * (0.3 + p), 0.12 * (0.3 + p), 0)
      } else {
        const age = pl.burnedAt !== null ? this.now - pl.burnedAt : PLANK_FALL_SEC
        if (age >= PLANK_FALL_SEC) {
          rig.mesh.visible = false
        } else {
          rig.mesh.visible = true
          rig.mat.color.copy(CHAR_COLOR)
          rig.mat.emissive.setRGB(0.25 * (1 - age / PLANK_FALL_SEC), 0.05, 0)
          rig.mesh.position.set(rig.x, -0.5 * 14 * age * age, rig.z)
          const spin = (pl.col % 2 === 0 ? 1 : -1) * age * 3
          rig.mesh.rotation.set(spin * 0.6, 0, spin)
        }
      }
    }
  }

  /** 火焰粒子：預警木板上冒火、燒到後段冒黑煙，兩端火盆常燃 */
  private emitFlames(dt: number) {
    this.flameAcc += dt
    if (this.flameAcc < 1 / 30) return
    this.flameAcc = 0
    const fx = this.scene3d.flames
    const r = this.ctx.random
    for (let i = 0; i < this.logic.planks.length; i++) {
      const pl = this.logic.planks[i]
      if (pl.state !== 'warning') continue
      const rig = this.scene3d.planks[i]
      const p = this.warnProgress(pl)
      if (r() < 0.35 + p * 0.55) fx.spawn(rig.x, PLANK_TOP + 0.1, rig.z, p, r)
      if (p > 0.5 && r() < 0.25) fx.spawn(rig.x, PLANK_TOP + 0.5, rig.z, p, r, true)
    }
    for (const b of this.scene3d.braziers) {
      if (r() < 0.7) fx.spawn(b.x, b.y, b.z, 0.6, r)
    }
  }

  private syncCharacters(dt: number) {
    for (const ps of this.logic.players) {
      const ch = this.chars.get(ps.id)
      if (!ch) continue
      if (ps.alive) {
        const x = toWorldX(ps.body.x)
        const z = toWorldZ(ps.body.y)
        ch.root.position.set(x, PLANK_TOP, z)
        const sp = Math.hypot(ps.body.vx, ps.body.vy)
        if (sp > 30) {
          const target = Math.atan2(ps.body.vx, ps.body.vy)
          const cur = this.facing.get(ps.id) ?? target
          let diff = target - cur
          while (diff > Math.PI) diff -= Math.PI * 2
          while (diff < -Math.PI) diff += Math.PI * 2
          const f = cur + diff * Math.min(1, dt * 12)
          this.facing.set(ps.id, f)
          ch.setFacing(f)
        }
        // 腳下木板正在燒：慌張動畫
        const under = this.logic.plankAtPos(ps.body.x, ps.body.y)
        if (under && under.state === 'warning' && sp < 40) ch.setAnimation('hit', 1)
        else ch.setAnimation(sp > 40 ? 'run' : 'idle', sp > 40 ? 0.8 + Math.min(1.4, sp / 300) : 1)
      } else {
        const f = this.falls.get(ps.id)
        if (f) {
          if (f.age < PLAYER_FALL_SEC) {
            f.age += dt
            f.vy -= 18 * dt
            f.x += f.vx * dt
            f.z += f.vz * dt
            f.y += f.vy * dt
            ch.root.position.set(f.x, Math.max(CANYON_FLOOR_Y, f.y), f.z)
            ch.root.rotation.y += dt * 6
            ch.setAnimation('fall', 1.4)
            ch.root.visible = f.age < PLAYER_FALL_SEC
          } else {
            ch.root.visible = false
          }
        }
      }
      ch.update(dt)
    }
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })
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
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    this.camPos.lerpVectors(this.scene3d.introCamPos, this.scene3d.camPos, ease)
    this.camLook.lerpVectors(this.scene3d.introCamLook, this.scene3d.camLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number) {
    const k = Math.min(1, dt * 5)
    this.camPos.lerp(this.scene3d.camPos, k)
    this.camLook.lerp(this.scene3d.camLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.shake = Math.max(0, this.shake - dt * 1.4)
    if (this.shake > 0.01) {
      this.engine.camera.position.x += (this.ctx.random() - 0.5) * this.shake
      this.engine.camera.position.y += (this.ctx.random() - 0.5) * this.shake
    }
    this.engine.camera.lookAt(this.camLook)
  }

  private currentRanks(): three.RankItem[] {
    const L = this.logic
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    const ref = L.finished ? L.finishedAt : this.started ? this.now : 0
    const final = L.finished ? L.scores() : null
    for (const p of L.players) {
      const sec = L.survivedSeconds(p, ref)
      scores[p.id] = final ? final[p.id] : sec
      details[p.id] = p.alive ? `${sec.toFixed(1)}s` : `🔥${sec.toFixed(1)}s`
    }
    return three.rankByScores(this.ctx.players, scores, details)
  }

  private project(x: number, y: number, z: number) {
    this.tmpV.set(x, y, z).project(this.engine.camera)
    return {
      x: (this.tmpV.x + 1) * 0.5 * this.hud.width,
      y: (1 - this.tmpV.y) * 0.5 * this.hud.height,
      ok: this.tmpV.z < 1,
    }
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)
    const L = this.logic
    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '燃燒的橋頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    const t = this.started ? this.now : 0
    draw.timerBar(g, Math.max(0, this.ctx.duration - t), this.ctx.duration)

    // 左上資訊（右上是主持人工具列）
    const sprint = L.isFinalSprint(t)
    draw.roundRect(g, 20, 16, 560, 128, 24, 'rgba(15, 23, 42, 0.74)', sprint ? '#ffe066' : 'rgba(255,255,255,0.25)', 3)
    draw.text(g, '🌉 燃燒的橋', 42, 50, 34, '#ffffff', 'left', 900)
    if (sprint) draw.text(g, '🔥 最後衝刺！', 300, 50, 28, '#ffe066', 'left', 900)
    draw.text(
      g,
      `存活 ${L.aliveCount()}/${L.players.length} 人 · 安全木板 ${L.safePlankCount()} 塊`,
      42,
      98,
      26,
      '#ffd8a8',
      'left',
      800,
    )
    draw.text(g, `中央綠旗區最晚燒 · 倖存 +${this.logic.survivorBonus} 分`, 42, 128, 20, 'rgba(255,255,255,0.7)', 'left', 700)

    // 預警木板上的燒斷倒數條（投影到木板前緣）
    for (let i = 0; i < L.planks.length; i++) {
      const pl = L.planks[i]
      if (pl.state !== 'warning') continue
      const rig = this.scene3d.planks[i]
      const s = this.project(rig.x, PLANK_TOP, rig.z + 0.75)
      if (!s.ok) continue
      const left = pl.warnTimer / (pl.warnDuration || 1)
      draw.roundRect(g, s.x - 28, s.y - 4, 56, 9, 4, 'rgba(0,0,0,0.5)')
      draw.roundRect(g, s.x - 28, s.y - 4, Math.max(4, 56 * left), 9, 4, left < 0.35 ? '#ff3b30' : '#ffe066')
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
    if (ps.alive) {
      this.ctx.sendToPlayers(
        { prompt: this.alivePrompt(), locked: false, score: `存活 ${this.now.toFixed(1)} 秒` },
        [playerId],
      )
    } else {
      const sec = this.logic.survivedSeconds(ps, this.now).toFixed(1)
      this.ctx.sendToPlayers({ prompt: '掉進深谷了！等待本局結束…', locked: true, score: `淘汰 ${sec} 秒` }, [playerId])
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
  gameId: '070-burning-bridge',
  thumbnail: '🌉',
  instructions: ({ survivorBonus }) => [
    `2～8 人共用 ${COLS}×${ROWS} 塊木板吊橋，滑動搖桿移動並互推搶佔安全位！`,
    `火焰會從左右兩端逐列蔓延（預警 ${EDGE_WARN_DURATION} 秒後燒斷），同時會有隨機火星點燃木板（預警 ${SPARK_WARN_DURATION} 秒）`,
    `踩上已燒斷破洞或掉出橋外即淘汰！存活越久分數越高，最後存活或撐到結束${survivorBonus === undefined ? '另有加分' : survivorBonus ? `額外 +${survivorBonus} 分` : '沒有額外加分'}`,
  ],
  controller: { type: 'joystick' },
  scoring: { unit: '分' },
  create: (ctx) => new BurningBridgeGame(ctx),
})
