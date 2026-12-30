import { stepToTime } from '@/sdk/physics'
import * as THREE from 'three'
import {
  defineGame,
  draw,
  three,
  type Canvas2D,
  type GameContext,
  type GameResult,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import {
  ARENA_CX,
  ARENA_CY,
  ARM_WARMUP,
  JUMP_COOLDOWN,
  JUMP_DURATION,
  SECOND_ARM_TIME,
  SECOND_ARM_WARN,
  SURVIVOR_BONUS,
  SpinDodgeLogic,
  roundTenth,
  type SpinArm,
} from './logic'
import {
  ARENA_R_W,
  ARM_Y,
  GHOST_COUNT,
  WORLD_SCALE,
  buildSpinDodgeScene,
  toWorldX,
  toWorldZ,
  type ArmRig,
  type SpinDodgeSceneRefs,
} from './scene3d'

const PODIUM_SEC = 5.5
/** 結束後先讓最後的擊飛演出跑完，再切頒獎台 */
const END_HOLD_SEC = 1.0
/** 跳躍最高點（世界單位）：低臂高度約 0.42～0.8，跳起來明顯越過 */
const JUMP_PEAK = 1.6
const GRASS_Y = -0.6

interface FloatText {
  pos: THREE.Vector3
  text: string
  color: string
  age: number
  life: number
}

interface KnockState {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  spin: number
  landed: boolean
  age: number
}

class SpinDodgeGame implements MiniGame {
  private logic!: SpinDodgeLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: SpinDodgeSceneRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private facing = new Map<string, number>()
  private wasJumping = new Map<string, boolean>()
  private knocks = new Map<string, KnockState>()
  private hud!: Canvas2D

  private started = false
  private paused = false
  private destroyed = false
  private now = 0
  private preTime = 0
  private preLastMs = 0
  private endedAt: number | null = null
  private podiumStartAt: number | null = null
  private endCalled = false

  private floats: FloatText[] = []
  private bannerText = ''
  private bannerUntil = -1
  private shakeUntil = 0
  private lastBroadcast = -1

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private tmpV = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new SpinDodgeLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    (this.ctx.options?.armSpeed ?? 85) / 100,
    )

    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x38bdf8,
      skyBottom: 0xe0f2fe,
      fogColor: 0xe0f2fe,
      fogNear: 70,
      fogFar: 200,
      fov: 42,
    })
    this.scene3d = buildSpinDodgeScene(this.ctx.random)
    this.engine.scene.add(this.scene3d.root)
    this.engine.sun.position.set(18, 34, 16)
    this.engine.sun.target.position.set(0, 0, 0)

    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const lp = this.logic.getPlayer(p.id)
      if (lp) {
        const x = toWorldX(lp.body.x)
        const z = toWorldZ(lp.body.y)
        ch.root.position.set(x, 0, z)
        // 開場面向中央塔座
        const f = Math.atan2(-x, -z)
        ch.setFacing(f)
        this.facing.set(p.id, f)
      }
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

    this.syncArms(0)
    this.engine.render()
    this.renderHud()

    // 倒數期間：開場運鏡＋角色 idle＋預熱中的橫臂閃爍
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.scene3d.updateAmbient(dt, this.preTime)
      this.updateIntroCamera(dt)
      this.syncArms(this.preTime)
      this.chars.forEach((ch) => ch.update(dt))
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    this.paused = false
    this.lastBroadcast = 0
    this.ctx.audio.go()
    this.ctx.audio.startBgm(128)
    this.ctx.sendToPlayers({
      prompt: '搖桿跑位，橫臂掃來按「跳！」躍過！',
      locked: false,
      score: '存活中',
    })
  }

  pause() {
    this.paused = true
    this.ctx.audio.pauseBgm()
  }

  resume() {
    this.paused = false
    if (this.started && this.podiumStartAt === null) this.ctx.audio.resumeBgm()
  }

  onPlayerInput(input: PlayerInput) {
    const id = input.playerId
    if (input.inputType === 'axis') {
      const d = input.inputData ?? {}
      this.logic.setStick(id, Number(d.x) || 0, Number(d.y) || 0)
      return
    }
    if (input.inputType === 'press') {
      if (!this.started || this.paused) return
      const d = input.inputData ?? {}
      if (d.id !== undefined && d.id !== 'a') return
      if (this.logic.tryJump(id)) {
        this.ctx.audio.whoosh()
        const p = this.logic.getPlayer(id)
        if (p) this.particles.spawnDust(toWorldX(p.body.x), 0, toWorldZ(p.body.y), 4)
      }
    }
  }

  onPlayerDisconnected(playerId: string) {
    this.logic.clearStick(playerId)
  }

  update(dt: number, now: number) {
    const previousFrame = this.now
    this.now = now
    const fxDt = Math.min(0.05, Math.max(0, dt))

    if (this.started && !this.paused && !this.logic.ended) {
      const events = stepToTime(this.logic, now, 0.05, previousFrame)
      for (const ev of events) this.handleEvent(ev)

      // 節流更新存活玩家的手機分數顯示（每 0.5 秒）
      if (this.logic.now - this.lastBroadcast >= 0.5) {
        this.lastBroadcast = this.logic.now
        const aliveIds = this.logic.players.filter((p) => p.alive).map((p) => p.id)
        if (aliveIds.length > 0) {
          this.ctx.sendToPlayers({ score: `存活 ${this.logic.now.toFixed(1)} 秒` }, aliveIds)
        }
      }
    }

    if (this.started && this.logic.ended && this.endedAt === null) {
      this.endedAt = now
    }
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
      this.syncArms(this.logic.now)
      this.syncCharacters(fxDt)
      this.scene3d.updateAmbient(fxDt, now)
      this.updatePlayCamera(fxDt)
      this.particles.update(fxDt)
      for (const f of this.floats) {
        f.age += fxDt
        f.pos.y += 1.2 * fxDt
      }
      this.floats = this.floats.filter((f) => f.age < f.life)
    } else {
      this.chars.forEach((ch) => ch.update(0))
    }

    if (this.ctx.stage.closest('[data-media-capture]')) {
      const { dataset } = this.engine.canvas
      dataset.previewStage = this.logic.ended ? 'transition' : this.logic.arms[1].active ? '2' : '1'
      dataset.previewArm = JSON.stringify({
        players: this.logic.players.map(({ body: { x, y }, alive, jumpCooldown }) =>
          alive ? { x: x - ARENA_CX, y: y - ARENA_CY, jumpCooldown } : null),
        arms: this.logic.arms.filter(arm => arm.active).map(({ angle, dir, speed }) => ({ angle, dir, speed })),
      })
    }
    this.engine.render()
    this.renderHud()
  }

  private handleEvent(ev: ReturnType<SpinDodgeLogic['step']>[number]) {
    if (ev.type === 'arm1-active') {
      this.bannerText = '⚙️ 旋轉臂啟動！'
      this.bannerUntil = this.logic.now + 1.8
      this.ctx.audio.beep(520, 0.14, 'triangle', 0.2)
    } else if (ev.type === 'arm2-warn') {
      this.bannerText = '⚠️ 反向第二旋轉臂即將啟動！'
      this.bannerUntil = SECOND_ARM_TIME
      this.ctx.audio.beep(440, 0.18, 'triangle', 0.13)
    } else if (ev.type === 'arm2-active') {
      this.bannerText = '🌀 雙旋轉臂全速啟動！'
      this.bannerUntil = this.logic.now + 2.2
      this.ctx.audio.beep(780, 0.22, 'triangle', 0.14)
    } else if (ev.type === 'dodged' && ev.playerId) {
      const x = toWorldX(ev.x ?? 0)
      const z = toWorldZ(ev.y ?? 0)
      this.floats.push({ pos: new THREE.Vector3(x, 3.0, z), text: '✨ 跳過！', color: '#ffe066', age: 0, life: 0.8 })
      this.particles.spawnSparks(x, 1.2, z, 0xfacc15, 6)
      this.ctx.audio.beep(880, 0.06, 'sine', 0.12)
    } else if (ev.type === 'eliminated' && ev.playerId) {
      const p = this.logic.getPlayer(ev.playerId)
      const rp = this.ctx.player(ev.playerId)
      const x = toWorldX(ev.x ?? 0)
      const z = toWorldZ(ev.y ?? 0)
      this.ctx.audio.hit()
      this.ctx.audio.fail()
      this.knocks.set(ev.playerId, {
        x,
        y: 0,
        z,
        vx: (p?.knockVx ?? 400) * WORLD_SCALE,
        vy: 8,
        vz: (p?.knockVy ?? -300) * WORLD_SCALE,
        spin: 0,
        landed: false,
        age: 0,
      })
      this.floats.push({ pos: new THREE.Vector3(x, 3.0, z), text: '💥 淘汰！', color: '#ff6b6b', age: 0, life: 1.0 })
      this.particles.spawnSparks(x, 0.9, z, rp ? new THREE.Color(rp.hex).getHex() : 0xff6b6b, 16)
      this.particles.spawnDust(x, 0, z, 6)
      this.shakeUntil = this.now + 0.28
      const sec = (p?.eliminatedAt ?? this.logic.now).toFixed(1)
      this.ctx.sendToPlayers(
        { locked: true, prompt: `💥 被旋轉臂掃中！存活 ${sec} 秒`, score: `${sec} 秒` },
        [ev.playerId],
      )
    }
  }

  /** 橫臂：角度直接取 logic（rotation.y = -angle，2D 順時針 = 俯視順時針） */
  private syncArms(t: number) {
    const L = this.logic
    const dual = L.arms[1].active
    this.scene3d.hubCap.rotation.y = -L.arms[0].angle
    this.scene3d.hubCoreMat.color.setHex(dual ? 0xff4d94 : 0xffc12e)
    this.scene3d.hubCoreMat.emissive.setHex(dual ? 0xff4d94 : 0xffc12e)
    const rimHex = dual ? 0xff5ca8 : 0x38bdf8
    this.scene3d.rimMat.color.setHex(rimHex)
    this.scene3d.rimMat.emissive.setHex(rimHex)
    this.scene3d.rimMat.emissiveIntensity = 0.45 + 0.25 * Math.sin(t * 5)

    L.arms.forEach((arm, i) => this.syncArm(arm, this.scene3d.arms[i], t))
  }

  private syncArm(arm: SpinArm, rig: ArmRig, t: number) {
    const visible = arm.active || arm.warning
    rig.pivot.visible = visible
    rig.pivot.rotation.y = -arm.angle
    // 前進側：dir=+1 角度增加 → 本地 +Z 側
    rig.chevrons.scale.z = arm.dir
    if (!visible) {
      for (const g of rig.ghosts) g.visible = false
      return
    }
    if (!arm.active) {
      // 預熱／預警：半透明閃爍、尚未通電
      const pulse = 0.5 + 0.5 * Math.sin(t * 14)
      rig.bodyMat.opacity = 0.35 + 0.4 * pulse
      rig.stripeMat.opacity = rig.bodyMat.opacity
      rig.bodyMat.emissiveIntensity = 0.2 + 0.5 * pulse
      rig.chevronMat.opacity = 0.5 + 0.4 * pulse
    } else {
      rig.bodyMat.opacity = 1
      rig.stripeMat.opacity = 1
      rig.bodyMat.emissiveIntensity = 0.15 + Math.min(0.4, arm.speed * 0.1)
      rig.chevronMat.opacity = 0.85
    }
    rig.bodyMat.transparent = rig.bodyMat.opacity < 1
    rig.stripeMat.transparent = rig.bodyMat.transparent

    // 風切殘影：越轉越快越明顯
    const strength = arm.active ? Math.max(0, Math.min(1, (arm.speed - 0.95) / 1.3)) : 0
    for (let i = 0; i < GHOST_COUNT; i++) {
      const g = rig.ghosts[i]
      const op = strength * (0.42 - i * 0.09)
      if (op <= 0.01) {
        g.visible = false
        continue
      }
      const a = arm.angle - arm.dir * (i + 1) * 0.055 * arm.speed
      g.visible = true
      g.position.set(Math.cos(a) * rig.ghostMid, ARM_Y, Math.sin(a) * rig.ghostMid)
      g.rotation.y = -a
      rig.ghostMats[i].opacity = op
    }
  }

  private syncCharacters(dt: number) {
    for (const p of this.logic.players) {
      const ch = this.chars.get(p.id)
      if (!ch) continue
      if (p.alive) {
        const x = toWorldX(p.body.x)
        const z = toWorldZ(p.body.y)
        const jumping = p.jumpLeft > 0
        const prog = jumping ? 1 - p.jumpLeft / JUMP_DURATION : 0
        const h = jumping ? Math.sin(prog * Math.PI) * JUMP_PEAK : 0
        ch.root.position.set(x, h, z)
        const sp = Math.hypot(p.body.vx, p.body.vy)
        if (sp > 30) {
          const target = Math.atan2(p.body.vx, p.body.vy)
          const cur = this.facing.get(p.id) ?? target
          let diff = target - cur
          while (diff > Math.PI) diff -= Math.PI * 2
          while (diff < -Math.PI) diff += Math.PI * 2
          const f = cur + diff * Math.min(1, dt * 12)
          this.facing.set(p.id, f)
          ch.setFacing(f)
        }
        if (jumping) ch.setAnimation('jump', 1)
        else if (sp > 40) ch.setAnimation('run', 0.8 + Math.min(1.4, sp / 260))
        else ch.setAnimation('idle', 1)

        if (this.wasJumping.get(p.id) && !jumping) this.particles.spawnDust(x, 0, z, 3)
        this.wasJumping.set(p.id, jumping)
      } else {
        const k = this.knocks.get(p.id)
        if (k && !k.landed) {
          k.age += dt
          k.vy -= 20 * dt
          k.x += k.vx * dt
          k.z += k.vz * dt
          k.y += k.vy * dt
          k.spin += 11 * dt
          const r = Math.hypot(k.x, k.z)
          const floorY = r > ARENA_R_W + 0.8 ? GRASS_Y : 0
          if (k.age > 0.25 && k.y <= floorY) {
            // 落地：一律落在擂台外的草地上
            k.landed = true
            const minR = ARENA_R_W + 1.8
            if (r < minR) {
              const nx = r > 1e-3 ? k.x / r : 1
              const nz = r > 1e-3 ? k.z / r : 0
              k.x = nx * minR
              k.z = nz * minR
            }
            k.y = GRASS_Y
            ch.root.rotation.y = 0
            ch.setFacing(Math.atan2(-k.x, -k.z))
            ch.setAnimation('lose', 1)
            this.particles.spawnDust(k.x, GRASS_Y, k.z, 5)
          } else {
            ch.root.rotation.y = k.spin
            ch.setAnimation('fall', 1.4)
          }
          ch.root.position.set(k.x, k.y, k.z)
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
    this.chars.forEach((ch) => (ch.root.rotation.y = 0))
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
    const k = Math.min(1, dt * 5)
    this.camPos.lerp(this.scene3d.camPos, k)
    this.camLook.lerp(this.scene3d.camLook, k)
    this.engine.camera.position.copy(this.camPos)
    if (this.now < this.shakeUntil) {
      const s = (this.shakeUntil - this.now) * 1.2
      this.engine.camera.position.x += (this.ctx.random() - 0.5) * s
      this.engine.camera.position.y += (this.ctx.random() - 0.5) * s
    }
    this.engine.camera.lookAt(this.camLook)
  }

  private currentRanks(): three.RankItem[] {
    const L = this.logic
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    const t = L.ended ? L.endTime : L.now
    for (const p of L.players) {
      if (p.alive) {
        scores[p.id] = L.ended ? roundTenth(roundTenth(t) + SURVIVOR_BONUS) : t
        details[p.id] = L.ended ? `👑${t.toFixed(1)}s` : `存活${t.toFixed(1)}s`
      } else {
        scores[p.id] = p.eliminatedAt ?? 0
        details[p.id] = `💥${(p.eliminatedAt ?? 0).toFixed(1)}s`
      }
    }
    return three.rankByScores(this.ctx.players, scores, details)
  }

  /** 世界座標 → HUD 1920×1080 座標 */
  private project(x: number, y: number, z: number): { x: number; y: number; ok: boolean } {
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
      three.drawPodiumHud(g, '旋轉臂閃避頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 頂部中央倒數條
    const remaining = Math.max(0, this.ctx.duration - L.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 左上：標題、存活數、橫臂狀態（右上是主持人工具列，不放 HUD）
    draw.roundRect(g, 24, 20, 540, 176, 24, 'rgba(15, 23, 42, 0.72)', 'rgba(255,255,255,0.25)', 3)
    draw.text(g, '🌀 旋轉臂閃避', 48, 56, 36, '#ffffff', 'left', 900)
    draw.text(g, `存活 ${L.aliveCount()} / ${L.players.length}`, 400, 56, 28, '#70e0ff', 'left', 800)
    let status: string
    let statusColor: string
    if (L.arms[1].active) {
      status = '🌀 雙旋轉臂啟動中！'
      statusColor = '#ff6ba8'
    } else if (L.now >= SECOND_ARM_WARN) {
      status = `⚠️ 第二臂倒數 ${Math.max(0, SECOND_ARM_TIME - L.now).toFixed(1)}s`
      statusColor = '#ffc12e'
    } else if (L.now < ARM_WARMUP) {
      status = '⚙️ 旋轉臂預熱中…'
      statusColor = '#ffe066'
    } else {
      status = `⏳ 第二臂於 ${Math.ceil(Math.max(0, SECOND_ARM_TIME - L.now))}s 後啟動`
      statusColor = 'rgba(255,255,255,0.85)'
    }
    draw.text(g, status, 48, 104, 28, statusColor, 'left', 800)
    draw.text(g, `${L.arms[0].dir === 1 ? '↻ 順時針' : '↺ 逆時針'}　按「跳！」躍過低橫臂`, 48, 150, 24, 'rgba(255,255,255,0.75)', 'left', 700)

    // 中央事件橫幅
    if (this.bannerText && L.now < this.bannerUntil) {
      draw.roundRect(g, 640, 84, 640, 56, 28, 'rgba(15, 23, 42, 0.85)', '#ffc12e', 3)
      draw.text(g, this.bannerText, 960, 112, 30, '#ffe066', 'center', 900)
    }

    // 角色腳下的跳躍冷卻條
    for (const p of L.players) {
      if (!p.alive || p.jumpLeft > 0 || p.jumpCooldown <= 0) continue
      const s = this.project(toWorldX(p.body.x), 0, toWorldZ(p.body.y) + 0.9)
      if (!s.ok) continue
      const ratio = 1 - p.jumpCooldown / JUMP_COOLDOWN
      draw.roundRect(g, s.x - 26, s.y, 52, 9, 5, 'rgba(0,0,0,0.6)')
      draw.roundRect(g, s.x - 26, s.y, Math.max(5, 52 * ratio), 9, 5, '#4cc9f0')
    }

    // 飄字（3D 位置投影到 HUD）
    for (const f of this.floats) {
      const s = this.project(f.pos.x, f.pos.y, f.pos.z)
      if (!s.ok) continue
      g.save()
      g.globalAlpha = Math.max(0, 1 - f.age / f.life)
      draw.text(g, f.text, s.x, s.y, 34, f.color, 'center', 900)
      g.restore()
    }

    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
  }

  getResult(): GameResult | null {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return this.logic.getResult()
  }

  destroy() {
    this.destroyed = true
    this.floats = []
    this.ctx.audio.stopBgm()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '064-spin-dodge',
  instructions: ({ armSpeed }) => [
    armSpeed ? `搖桿移動避開橫臂。橫臂起步${armSpeed < 85 ? '慢' : armSpeed > 85 ? '快' : '適中'}，會越轉越快。` : '搖桿移動避開橫臂，橫臂會越轉越快。',
    '按「跳！」跳過橫臂，等 0.85 秒才能再跳。25 秒後多一根反向橫臂。',
    `撐越久分數越高，撐到最後多 ${SURVIVOR_BONUS} 分！`,
  ],
  thumbnail: '🌀',
  controller: { type: 'joystick', actionButton: '跳！' },
  scoring: { unit: '分' },
  create: (ctx) => new SpinDodgeGame(ctx),
})
