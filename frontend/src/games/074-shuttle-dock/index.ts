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
import { pinOn } from '@/animations/core/limb-pin'
import {
  DOCK_HOLD_TIME,
  MAX_SPEED,
  PAD_R,
  SAFE_DOCK_SPEED,
  SHIP_R,
  ShuttleDockLogic,
  type ShipState,
} from './logic'
import { ARENA_D, ARENA_W, FLY_Y, S, buildShuttleScene, localX, localZ, type ArenaRig, type ShuttleSceneRefs } from './scene3d'

const PODIUM_SEC = 5.5

class ShuttleDockGame implements MiniGame {
  private logic!: ShuttleDockLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: ShuttleSceneRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null
  private endCalled = false
  private lastSent = new Map<string, number>()
  private hitFlash = new Map<string, number>()
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private projVec = new THREE.Vector3()
  private tmpVec = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    const ids = this.ctx.players.map((p) => p.id)
    this.logic = new ShuttleDockLogic(ids, this.ctx.duration, this.ctx.random, undefined, this.ctx.options?.stages)

    // 太空：深色天空（不用預設藍天）
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x02030c,
      skyBottom: 0x141a44,
      fogColor: 0x0a0f2c,
      fogNear: 90,
      fogFar: 260,
      fov: 40,
    })
    this.scene3d = buildShuttleScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.scene3d.root)
    const c = this.scene3d.center
    this.engine.sun.position.set(c.x + 16, 30, c.z + 14)
    this.engine.sun.target.position.copy(c)

    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 每艘太空船座艙裡坐著玩家的動物駕駛員
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.root.scale.setScalar(0.24)
      ch.root.position.set(0.02, -0.08, 0)
      ch.setLabelVisible(false)
      ch.root.rotation.y = Math.PI / 2
      ch.setAnimation('idle', 1)
      this.scene3d.arenas.get(p.id)?.shipModel.add(ch.root)
      this.chars.set(p.id, ch)
    })

    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    this.camPos.copy(this.scene3d.introCamPos)
    this.camLook.copy(this.scene3d.introCamLook)
    this.applyCamera()
    this.syncArenas(0)
    this.engine.render()
    this.renderHud()

    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      const k = Math.min(1, this.preTime / 2.4)
      const ease = 1 - Math.pow(1 - k, 3)
      this.camPos.lerpVectors(this.scene3d.introCamPos, this.scene3d.camPos, ease)
      this.camLook.lerpVectors(this.scene3d.introCamLook, this.scene3d.camLook, ease)
      this.applyCamera()
      this.scene3d.updateAmbient(dt, this.preTime)
      this.syncArenas(dt)
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(112)
    this.ctx.sendToPlayers({
      prompt: '傾斜手機推進，低速停靠綠色對接坪 0.45 秒！',
      score: '第 1/3 關・0 分',
      locked: false,
    })
  }

  onPlayerInput(input: PlayerInput) {
    if (this.podiumStartAt !== null) return
    if (input.inputType !== 'tilt' && input.inputType !== 'axis') return
    const d = input.inputData ?? {}
    this.logic.setInput(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
  }

  onPlayerDisconnected(playerId: string) {
    this.logic.clearInput(playerId)
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(dt, 0.1)
    const fxDt = Math.min(0.05, Math.max(0, dt))

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.updateAmbient(fxDt, now)
      this.scene3d.podium.updateCamera(this.engine.camera, fxDt, elapsed, this.particles)
      this.chars.forEach((ch) => this.updatePilot(ch, fxDt))
      this.particles.update(fxDt)
      if (elapsed >= PODIUM_SEC && !this.endCalled) {
        this.endCalled = true
        this.ctx.end()
      }
    } else if (this.started) {
      const ev = this.logic.step(safeDt, now)

      for (const h of ev.hits) {
        const arena = this.scene3d.arenas.get(h.playerId)
        const wx = (arena?.center.x ?? 0) + localX(h.x)
        const wz = (arena?.center.z ?? 0) + localZ(h.y)
        this.hitFlash.set(h.playerId, now)
        if (h.kind === 'fast-pad') {
          this.ctx.audio.beep(260, 0.12, 'sawtooth', 0.16)
          this.particles.spawnSparks(wx, FLY_Y, wz, 0xffc12e, 10)
          this.triggerShock(arena, h.x, h.y, 0xffa02e)
          this.sendThrottled(h.playerId, '⚠️ 速度太快！反推減速再停靠', false)
        } else if (h.kind === 'asteroid') {
          this.ctx.audio.hit()
          this.particles.spawnSparks(wx, FLY_Y, wz, 0xff7b54, 14)
          this.particles.spawnDust(wx, FLY_Y - 0.1, wz, 5)
          this.triggerShock(arena, h.x, h.y, 0xff5a5f)
          this.sendThrottled(h.playerId, '💥 撞到小行星！小心繞開', false)
        } else {
          this.ctx.audio.beep(180, 0.08, 'triangle', 0.12)
          this.particles.spawnSparks(wx, FLY_Y, wz, 0x7dd3fc, 6)
        }
      }

      for (const cl of ev.clears) {
        this.ctx.audio.success()
        const arena = this.scene3d.arenas.get(cl.playerId)
        const stage = this.logic.stages[cl.stageIndex]
        if (arena && stage) {
          const wx = arena.center.x + localX(stage.pad.x)
          const wz = arena.center.z + localZ(stage.pad.y)
          this.particles.spawnSparks(wx, FLY_Y + 0.2, wz, 0x3ddc84, 18)
          if (cl.allCleared) this.particles.spawnConfetti(wx, FLY_Y + 0.6, wz, 40)
          this.triggerShock(arena, stage.pad.x, stage.pad.y, 0x3ddc84)
        }
        const score = this.logic.scoreOf(cl.playerId)
        this.lastSent.set(cl.playerId, now)
        if (cl.allCleared) {
          this.ctx.sendToPlayers(
            { prompt: `🚀 全通 3 關！用時 ${cl.clearedAt.toFixed(1)} 秒`, score: `${score} 分（全通）`, locked: true },
            [cl.playerId],
          )
        } else {
          const nextNum = cl.stageIndex + 2
          const nextName = this.logic.stages[cl.stageIndex + 1]?.name ?? ''
          this.ctx.sendToPlayers(
            { prompt: `✨ 第 ${nextNum}/3 關：${nextName}`, score: `第 ${nextNum}/3 關・${score} 分`, locked: false },
            [cl.playerId],
          )
        }
      }

      this.scene3d.updateAmbient(fxDt, now)
      this.syncArenas(fxDt)
      this.updatePlayCamera(fxDt)
      this.particles.update(fxDt)

      if (this.logic.isOver(now)) this.enterPodium(now)
    }

    this.engine.render()
    this.renderHud()
  }

  private sendThrottled(playerId: string, prompt: string, locked: boolean) {
    const prev = this.lastSent.get(playerId) ?? -1
    if (this.now - prev < 0.35) return
    this.lastSent.set(playerId, this.now)
    const ship = this.logic.ships.get(playerId)
    const stText = ship && ship.clearedAt === null ? `第 ${ship.stageIndex + 1}/${this.logic.stageCount} 關` : '全通'
    this.ctx.sendToPlayers({ prompt, score: `${stText}・${this.logic.scoreOf(playerId)} 分`, locked }, [playerId])
  }

  private triggerShock(arena: ArenaRig | undefined, x: number, y: number, color: number) {
    if (!arena) return
    arena.shock.position.set(localX(x), FLY_Y, localZ(y))
    arena.shockAge = 0
    arena.shockColor = color
    arena.shockMat.color.setHex(color)
  }

  /** 坐在艙裡：腿往機頭伸、收在船身內，不從船底伸出來；登上頒獎台後就恢復站姿 */
  private updatePilot(ch: three.PartyCharacter, dt: number) {
    const ship = ch.root.parent
    if (this.podiumStartAt === null && ship) {
      const r = SHIP_R * S
      ch.pin({
        hips: pinOn(ship, { x: 0, y: r * 0.12, z: 0 }).at,
        leftFoot: pinOn(ship, { x: r * 0.45, y: r * 0.05, z: -r * 0.08 }),
        rightFoot: pinOn(ship, { x: r * 0.45, y: r * 0.05, z: r * 0.08 }),
      })
    }
    ch.update(dt)
  }

  private enterPodium(now: number) {
    if (this.podiumStartAt !== null) return
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })
    // 駕駛員離開座艙登上頒獎台
    this.chars.forEach((ch) => {
      ch.pin(null)
      this.engine.scene.add(ch.root)
      ch.root.scale.setScalar(1)
      ch.root.rotation.set(0, 0, 0)
    })
    this.scene3d.podium.placeCharacters(this.currentRanks(), this.chars, this.particles)
    const o = this.scene3d.podium.group.position
    this.engine.sun.position.set(o.x + 16, 30, o.z + 18)
    this.engine.sun.target.position.copy(o)
  }

  // ── 3D 同步 ──

  private syncArenas(dt: number) {
    const t = this.started ? this.now : this.preTime
    this.ctx.players.forEach((p) => {
      const ship = this.logic.ships.get(p.id)
      const arena = this.scene3d.arenas.get(p.id)
      const ch = this.chars.get(p.id)
      if (!ship || !arena || !ch) return
      const stage = this.logic.currentStage(ship)

      // 1. 依關卡擺放對接站、起點與小行星
      if (arena.stageShown !== ship.stageIndex) {
        arena.stageShown = ship.stageIndex
        arena.pad.position.set(localX(stage.pad.x), 0, localZ(stage.pad.y))
        arena.startRing.position.set(localX(stage.start.x), 0.02, localZ(stage.start.y))
        arena.asteroids.forEach((m, k) => {
          const a = stage.asteroids[k]
          m.visible = !!a
          if (a) {
            m.position.set(localX(a.x), FLY_Y, localZ(a.y))
            m.scale.set(a.r * S * 1.02, a.r * S * 0.92, a.r * S)
          }
        })
        const windMag = Math.hypot(stage.wind.x, stage.wind.y)
        arena.windGroup.visible = windMag > 1e-3
        if (windMag > 1e-3) {
          const ang = Math.atan2(stage.wind.y, stage.wind.x)
          arena.windArrow.rotation.y = -ang
          arena.windStreaks.forEach((s) => (s.rotation.y = -ang))
        }
      }
      stage.asteroids.forEach((a, k) => {
        const m = arena.asteroids[k]
        if (m) {
          m.rotation.y = -a.angle
          m.rotation.x = a.angle * 0.4
        }
      })
      if (arena.windGroup.visible) {
        arena.windStreaks.forEach((s, i) => {
          const sx = ((((i * 29.7 + t * stage.wind.x * 2.4) % 100) + 100) % 100)
          const sy = ((((i * 19.3 + t * stage.wind.y * 2.4) % 72) + 72) % 72)
          s.position.x = localX(sx)
          s.position.z = localZ(sy)
        })
      }

      // 2. 太空船（位置 = logic 位置；撞擊只震動整個甲板群組）
      const sx = localX(ship.x)
      const sz = localZ(ship.y)
      const cleared = ship.clearedAt !== null
      const bob = cleared ? Math.sin(t * 3) * 0.08 + 0.15 : Math.sin(t * 2.2 + sx) * 0.03
      arena.ship.position.set(sx, FLY_Y + bob, sz)
      arena.ship.rotation.y = -ship.heading
      const thrust = Math.hypot(ship.tx, ship.ty)
      // 依推進方向側傾，撞擊時劇烈搖擺
      const hitAge = t - (this.hitFlash.get(p.id) ?? -9)
      const wobble = hitAge < 0.5 ? Math.sin(hitAge * 40) * 0.5 * (1 - hitAge / 0.5) : 0
      arena.shipModel.rotation.x = wobble + (cleared ? Math.sin(t * 2) * 0.1 : 0)
      arena.shipModel.rotation.z = thrust * 0.12
      arena.hullMat.emissive.setHex(hitAge < 0.35 && Math.floor(hitAge * 16) % 2 === 0 ? 0xff3b3b : 0x000000)
      arena.shipShadow.position.set(sx, 0.02, sz)

      // 主尾焰
      const flameLen = !cleared && thrust > 0.12 ? (0.25 + thrust * 0.55) * (0.85 + 0.25 * Math.sin(t * 55)) : 0.001
      arena.flame.scale.set(1, flameLen, 1)
      arena.flameMat.opacity = flameLen > 0.01 ? 0.9 : 0

      // 尾焰粒子（從船尾往推進反方向噴出）
      if (!cleared && thrust > 0.14 && this.started) {
        const free = arena.flames.find((f) => f.life <= 0)
        if (free) {
          const back = ship.heading + Math.PI + (this.ctx.random() - 0.5) * 0.5
          const sp = (16 + thrust * 22) * S
          free.life = free.maxLife = 0.22 + this.ctx.random() * 0.14
          free.vx = ship.vx * 0.25 * S + Math.cos(back) * sp
          free.vz = ship.vy * 0.25 * S + Math.sin(back) * sp
          free.mesh.position.set(sx + Math.cos(ship.heading + Math.PI) * SHIP_R * S * 1.6, FLY_Y, sz + Math.sin(ship.heading + Math.PI) * SHIP_R * S * 1.6)
          free.mat.color.setHex(this.ctx.random() < 0.55 ? 0xffbe3b : 0x4cc9f0)
          free.mesh.visible = true
        }
      }
      for (const f of arena.flames) {
        if (f.life <= 0) continue
        f.life -= dt
        if (f.life <= 0) {
          f.mesh.visible = false
          continue
        }
        f.mesh.position.x += f.vx * dt
        f.mesh.position.z += f.vz * dt
        const k = f.life / f.maxLife
        f.mat.opacity = k
        f.mesh.scale.setScalar(0.6 + (1 - k) * 1.2)
      }

      // 3. 對接站指示燈：低速停留時依序點亮綠燈；高速接近閃橘紅燈
      const dist = Math.hypot(ship.x - stage.pad.x, ship.y - stage.pad.y)
      const speed = Math.hypot(ship.vx, ship.vy)
      const fast = !cleared && dist < PAD_R * 2.5 && speed > SAFE_DOCK_SPEED
      const ratio = cleared ? 1 : Math.min(1, ship.dockTimer / DOCK_HOLD_TIME)
      const lit = Math.round(ratio * arena.padLights.length)
      const blink = Math.floor(t * 8) % 2 === 0
      arena.padLights.forEach((m, i) => {
        if (fast) {
          m.color.setHex(blink ? 0xff7b2e : 0x3b1d0a)
          m.emissive.setHex(blink ? 0xff5a1f : 0x000000)
        } else if (i < lit) {
          m.color.setHex(0x86efac)
          m.emissive.setHex(0x22c55e)
        } else {
          const idle = (Math.floor(t * 6) % arena.padLights.length) === i
          m.color.setHex(idle ? 0x93c5fd : 0x1f2937)
          m.emissive.setHex(idle ? 0x1d4ed8 : 0x000000)
        }
        m.emissiveIntensity = 1.2
      })
      const pulse = 0.5 + 0.5 * Math.sin(t * 4.5)
      arena.padRingMat.color.setHex(fast ? 0xff9f43 : 0x3ddc84)
      arena.padRingMat.opacity = 0.55 + pulse * 0.4
      arena.padDiscMat.emissive.setHex(fast ? 0xff8c28 : 0x3ddc84)
      arena.padDiscMat.emissiveIntensity = 0.2 + pulse * 0.2 + (cleared ? 0.4 : 0)
      // 接近對接站時：飛船外圈顯示安全（綠）/ 過快（紅）
      arena.speedRing.visible = !cleared && dist < PAD_R * 2.4
      arena.speedRingMat.color.setHex(speed <= SAFE_DOCK_SPEED ? 0x3ddc84 : 0xff6e4a)

      // 4. 撞擊震動（整個甲板一起動，相對位置不變）與過關閃光
      if (ship.shakeTimer > 0) {
        const mag = Math.min(0.14, ship.shakeTimer * 0.5)
        arena.group.position.set(Math.sin(t * 95) * mag, 0, Math.cos(t * 115) * mag)
      } else {
        arena.group.position.set(0, 0, 0)
      }
      arena.floorMat.emissive.setHex(ship.clearFlashTimer > 0 ? 0x3ddc84 : 0x000000)
      arena.floorMat.emissiveIntensity = ship.clearFlashTimer * 0.6
      arena.borderMat.emissiveIntensity = cleared ? 0.6 + 0.4 * pulse : 0.55

      // 衝擊波
      if (arena.shockAge < 0.6) {
        arena.shockAge += dt
        const k = arena.shockAge / 0.6
        arena.shock.visible = true
        arena.shock.scale.setScalar(0.3 + k * (arena.shockColor === 0x3ddc84 ? 1.9 : 1.1))
        arena.shockMat.opacity = 1 - k
      } else {
        arena.shock.visible = false
      }

      // 駕駛員表情
      if (cleared) ch.setAnimation('victory', 1)
      else if (hitAge < 0.6) ch.setAnimation('hit', 1.2)
      else ch.setAnimation('idle', 1)
      this.updatePilot(ch, dt)
    })
  }

  private applyCamera() {
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
    this.engine.camera.updateMatrixWorld()
  }

  private updatePlayCamera(dt: number) {
    const k = Math.min(1, dt * 5)
    this.camPos.lerp(this.scene3d.camPos, k)
    this.camLook.lerp(this.scene3d.camLook, k)
    this.applyCamera()
  }

  // ── HUD ──

  private toScreen(v: THREE.Vector3) {
    this.projVec.copy(v).project(this.engine.camera)
    return { x: (this.projVec.x + 1) * 0.5 * this.hud.width, y: (1 - this.projVec.y) * 0.5 * this.hud.height }
  }

  private currentRanks(): three.RankItem[] {
    const details: Record<string, string> = {}
    for (const p of this.ctx.players) {
      const s = this.logic.ships.get(p.id)
      if (!s) continue
      details[p.id] = s.clearedAt !== null ? `🚀${this.logic.scoreOf(p.id)}分` : `${this.logic.scoreOf(p.id)}分`
    }
    return three.rankByScores(this.ctx.players, this.logic.scores(), details)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)
    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '太空接駁頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 左上標題與規則提示（避開右上主持人工具列）
    draw.roundRect(g, 24, 22, 610, 50, 25, 'rgba(8,12,40,0.78)', 'rgba(139,233,253,0.5)', 2)
    draw.text(g, '🚀 太空接駁・低速停靠綠色對接坪 0.45s', 329, 48, 23, '#e2ecff', 'center', 800)
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)

    this.ctx.players.forEach((p) => {
      const ship = this.logic.ships.get(p.id)
      const arena = this.scene3d.arenas.get(p.id)
      if (!ship || !arena) return
      this.drawArenaHud(g, p, ship, arena)
    })

    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
  }

  private drawArenaHud(g: CanvasRenderingContext2D, p: GameContext['players'][number], ship: ShipState, arena: ArenaRig) {
    const c = arena.center
    const tl = this.toScreen(this.tmpVec.set(c.x - ARENA_W / 2, 0, c.z - ARENA_D / 2))
    const tr = this.toScreen(this.tmpVec.set(c.x + ARENA_W / 2, 0, c.z - ARENA_D / 2))
    const br = this.toScreen(this.tmpVec.set(c.x + ARENA_W / 2, 0, c.z + ARENA_D / 2))
    const bl = this.toScreen(this.tmpVec.set(c.x - ARENA_W / 2, 0, c.z + ARENA_D / 2))
    const mid = this.toScreen(this.tmpVec.set(c.x, FLY_Y, c.z))
    const w = tr.x - tl.x
    const cleared = ship.clearedAt !== null
    const stage = this.logic.currentStage(ship)

    // 甲板上方名牌：名字 + 3 關進度點 + 分數
    const hw = Math.max(200, w)
    const hx = (tl.x + tr.x) / 2 - hw / 2
    const hy = tl.y - 44
    draw.roundRect(g, hx, hy, hw, 38, 14, 'rgba(13,21,52,0.86)', cleared ? '#3ddc84' : p.hex, 3)
    draw.text(g, p.name, hx + 12, hy + 19, 20, '#ffffff', 'left', 800, hw / 2 - 46)
    draw.text(g, `${this.logic.scoreOf(p.id)} 分`, hx + hw - 12, hy + 19, 20, '#ffc12e', 'right', 800)
    const dotX = hx + hw / 2 - 4
    for (let s = 0; s < this.logic.stageCount; s++) {
      const dx = dotX + (s - 1) * 18
      const done = ship.stageIndex > s
      const active = ship.stageIndex === s && !cleared
      g.beginPath()
      g.arc(dx, hy + 19, active ? 6.5 : 5.5, 0, Math.PI * 2)
      g.fillStyle = done ? '#3ddc84' : active ? '#4cc9f0' : 'rgba(255,255,255,0.22)'
      g.fill()
      if (active) {
        g.strokeStyle = '#fff'
        g.lineWidth = 2
        g.stroke()
      }
    }

    // 左下：關卡名稱；右下：速度條（標出安全停靠速度）
    const label = cleared ? '全通！' : `關卡 ${ship.stageIndex + 1}・${stage.name}`
    const lw = Math.max(120, label.length * 16 + 20)
    draw.roundRect(g, bl.x + 6, bl.y + 6, lw, 28, 10, 'rgba(0,0,0,0.6)')
    draw.text(g, label, bl.x + 14, bl.y + 20, 16, '#cfe8ff', 'left', 700)
    if (!cleared) {
      const gw = Math.max(80, Math.min(130, w * 0.28))
      const gx = br.x - gw - 6
      const gy = br.y + 12
      const speed = Math.hypot(ship.vx, ship.vy)
      const ratio = Math.min(1, speed / MAX_SPEED)
      draw.roundRect(g, gx, gy, gw, 16, 8, 'rgba(0,0,0,0.6)', 'rgba(255,255,255,0.3)', 1.2)
      const barColor = speed <= SAFE_DOCK_SPEED ? '#3ddc84' : speed <= SAFE_DOCK_SPEED * 1.6 ? '#ffc12e' : '#ff5a5f'
      if (ratio > 0.02) draw.roundRect(g, gx + 1, gy + 1, Math.max(14, (gw - 2) * ratio), 14, 7, barColor)
      const mx = gx + gw * (SAFE_DOCK_SPEED / MAX_SPEED)
      g.strokeStyle = '#fff'
      g.lineWidth = 2
      g.beginPath()
      g.moveTo(mx, gy - 3)
      g.lineTo(mx, gy + 19)
      g.stroke()
      draw.text(g, '速度', gx - 6, gy + 8, 14, '#cfe8ff', 'right', 700)
    }

    // 浮動提示（太快、撞擊、進下一關）
    if (ship.toastTimer > 0 && ship.toast) {
      g.save()
      g.globalAlpha = Math.min(1, ship.toastTimer * 2.2)
      const tw = Math.min(w * 0.9, Math.max(170, ship.toast.length * 20 + 30))
      const ty = tl.y + (bl.y - tl.y) * 0.2
      draw.roundRect(g, mid.x - tw / 2, ty - 18, tw, 36, 18, 'rgba(8,12,32,0.88)', ship.toastColor, 2.5)
      draw.text(g, ship.toast, mid.x, ty, 19, ship.toastColor, 'center', 800)
      g.restore()
    }

    // 全通徽章
    if (cleared) {
      const bw = Math.min(w * 0.8, 280)
      draw.roundRect(g, mid.x - bw / 2, mid.y - 44, bw, 76, 18, 'rgba(10,32,26,0.88)', '#3ddc84', 3.5)
      draw.text(g, '🚀 全關接駁完成！', mid.x, mid.y - 20, 24, '#3ddc84', 'center', 900)
      draw.text(g, `用時 ${ship.clearedAt!.toFixed(1)}s`, mid.x, mid.y + 12, 20, '#ffc12e', 'center', 700)
    }
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    if (this.started && this.podiumStartAt === null) this.ctx.audio.resumeBgm()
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
  gameId: '074-shuttle-dock',
  thumbnail: '🚀',
  instructions: [
    '傾斜手機（或推搖桿）控制太空船推進，感受太空低阻力慣性',
    '以低速平穩停靠在發光綠色對接坪 0.45 秒即可過關（太快會被彈開！）',
    '全員挑戰相同 3 關：空曠練習 → 小行星障礙 → 雙小行星＋太陽風',
    '每關 +100 分，全通再加剩餘秒數 × 10 分！',
  ],
  controller: { type: 'tilt' },
  scoring: { unit: '分' },
  create: (ctx) => new ShuttleDockGame(ctx),
})
