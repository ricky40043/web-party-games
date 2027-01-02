import * as THREE from 'three'
import {
  defineGame,
  draw,
  three,
  type Canvas2D,
  type ControllerState,
  type GameContext,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import { CX, CY, IcePushLogic, SHRINK_DELAY, type IcePlayer } from './logic'
import { buildIceScene, ICE_R0, ICE_TOP, S, toWorldX, toWorldZ, type IceSceneRefs } from './scene3d'

const SEND_GAP_MS = 320
const PODIUM_SEC = 5.5
const POPUP_SEC = 1.4

interface Popup {
  pos: THREE.Vector3
  text: string
  color: string
  at: number
}

interface FallAnim {
  x: number
  z: number
  vx: number
  vz: number
  t: number
  splashed: boolean
  spin: number
}

class IcePushGame implements MiniGame {
  private logic!: IcePushLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: IceSceneRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null

  private shake = 0
  private popups: Popup[] = []
  private falls = new Map<string, FallAnim>()
  private hitUntil = new Map<string, number>()
  private chunkAccum = 0
  private trailAccum = 0
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private tmp = new THREE.Vector3()

  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()
  private prevReady = new Map<string, boolean>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new IcePushLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    (this.ctx.options?.dashCooldownMs ?? 2500) / 1000,
    )
    for (const p of this.ctx.players) this.prevReady.set(p.id, true)

    // 1. 明亮極地天空的 3D 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x4fb8f0,
      skyBottom: 0xe3f6ff,
      fogColor: 0xe3f6ff,
      fogNear: 70,
      fogFar: 190,
      fov: 42,
    })

    // 2. 冰海＋圓形浮冰台
    this.scene3d = buildIceScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.scene3d.root)
    this.scene3d.setIceRadius(ICE_R0, false, 0)
    this.engine.sun.position.set(18, 34, 20)
    this.engine.sun.target.position.set(0, 0, 0)

    // 3. 粒子（火花、彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 每位玩家的 Low Poly 動物角色
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const ip = this.logic.players.get(p.id)!
      ch.root.position.set(toWorldX(ip.x), ICE_TOP, toWorldZ(ip.y))
      ch.setFacing(Math.atan2(ip.dirX, ip.dirY))
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
    })
    this.syncPlayers(0, 0)

    // 5. 透明 HUD
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    this.camPos.copy(this.scene3d.introPos)
    this.camLook.copy(this.scene3d.introLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
    this.engine.render()
    this.renderHud()

    // 倒數期間：開場運鏡＋角色 idle
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.scene3d.updateAmbient(dt, this.preTime)
      this.updateIntroCamera(dt)
      this.chars.forEach((ch) => ch.update(dt))
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(128)
    this.ctx.sendToPlayers({
      prompt: '搖桿滑行，按「衝撞」把對手撞下浮冰！',
      score: '🧊 存活中 · 衝撞就緒',
      locked: false,
    })
  }

  private sendThrottled(id: string, state: ControllerState) {
    const p = this.logic.players.get(id)
    if (!p || !p.alive) return
    const nowMs = this.ctx.now()
    const last = this.lastSent.get(id) ?? -Infinity
    const queued = this.pending.get(id)
    if (queued) {
      Object.assign(queued, state)
      return
    }
    if (nowMs - last >= SEND_GAP_MS) {
      this.lastSent.set(id, nowMs)
      this.ctx.sendToPlayers(state, [id])
      return
    }
    this.pending.set(id, { ...state })
    this.ctx.setTimeout(() => {
      const s = this.pending.get(id)
      this.pending.delete(id)
      const cur = this.logic.players.get(id)
      if (!s || !cur || !cur.alive) return
      this.lastSent.set(id, this.ctx.now())
      this.ctx.sendToPlayers(s, [id])
    }, SEND_GAP_MS - (nowMs - last))
  }

  private sendImmediate(id: string, state: ControllerState) {
    this.pending.delete(id)
    this.lastSent.set(id, this.ctx.now())
    this.ctx.sendToPlayers(state, [id])
  }

  onPlayerInput(input: PlayerInput) {
    if (this.podiumStartAt !== null) return
    if (input.inputType === 'axis') {
      const d = input.inputData ?? {}
      this.logic.setStick(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
      return
    }
    if (input.inputType === 'press' && input.inputData?.id === 'a') {
      if (!this.started) return
      if (this.logic.dash(input.playerId)) {
        const ip = this.logic.players.get(input.playerId)!
        const rp = this.ctx.player(input.playerId)
        this.prevReady.set(input.playerId, false)
        this.ctx.audio.whoosh()
        const wx = toWorldX(ip.x)
        const wz = toWorldZ(ip.y)
        this.scene3d.ripple(wx, wz, new THREE.Color(rp?.hex ?? '#4cc9f0').getHex(), 0.7, 2.2, 0.3)
        for (let k = 0; k < 8; k++) {
          const a = Math.atan2(-ip.dirY, -ip.dirX) + (this.ctx.random() - 0.5) * 1.1
          const sp = 2 + this.ctx.random() * 3
          this.scene3d.snowPuff(wx - ip.dirX * 0.6, wz - ip.dirY * 0.6, Math.cos(a) * sp, Math.sin(a) * sp)
        }
        this.sendThrottled(input.playerId, {
          prompt: '💨 衝撞爆發！',
          score: `🧊 存活中 · 冷卻 ${this.logic.dashCooldownMs.toFixed(1)}s`,
        })
      }
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(Math.max(dt, 0), 0.1)

    if (this.started && this.podiumStartAt === null && this.logic.isOver(now)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.updateAmbient(safeDt, now)
      this.scene3d.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) this.ctx.end()
    } else if (this.started) {
      const res = this.logic.step(safeDt, now)
      this.handleEvents(res, now, safeDt)
      this.scene3d.setIceRadius(this.logic.iceRadius * S, now > SHRINK_DELAY, now)
      this.syncPlayers(safeDt, now)
      this.scene3d.updateAmbient(safeDt, now)
      this.particles.update(safeDt)
      this.updatePlayCamera(safeDt, now)
    } else {
      this.scene3d.updateAmbient(0, 0)
      this.chars.forEach((ch) => ch.update(0))
    }

    this.shake = Math.max(0, this.shake - safeDt * 2.4)
    this.popups = this.popups.filter((pp) => now - pp.at < POPUP_SEC)
    if (this.ctx.stage.closest('[data-media-capture]')) {
      this.engine.canvas.dataset.previewIce = JSON.stringify({
        radius: this.logic.iceRadius,
        players: this.ctx.players.map(({ id }) => {
          const { x, y, vx, vy, alive, dashCd } = this.logic.players.get(id)!
          return alive ? { x: x - CX, y: y - CY, vx, vy, dashCd } : null
        }),
      })
    }
    this.engine.render()
    this.renderHud()
  }

  private handleEvents(res: ReturnType<IcePushLogic['step']>, now: number, dt: number) {
    // 衝撞拖尾雪霧與冷卻就緒通知
    this.trailAccum += dt
    const emitTrail = this.trailAccum >= 0.03
    if (emitTrail) this.trailAccum = 0
    for (const rp of this.ctx.players) {
      const ip = this.logic.players.get(rp.id)!
      if (!ip.alive) continue
      if (ip.dashTimer > 0 && emitTrail) {
        this.scene3d.snowPuff(toWorldX(ip.x), toWorldZ(ip.y), -ip.vx * S * 0.15, -ip.vy * S * 0.15)
      }
      const ready = ip.dashCd <= 0
      if (ready && !this.prevReady.get(rp.id)) {
        this.prevReady.set(rp.id, true)
        this.sendThrottled(rp.id, {
          prompt: '⚡ 衝撞就緒！瞄準對手撞下去！',
          score: ip.knockouts > 0 ? `🧊 存活中 · 💥×${ip.knockouts}` : '🧊 存活中 · 衝撞就緒',
        })
      }
    }

    // 互撞：火花＋冰屑＋角色受擊彈動
    for (const h of res.hits) {
      this.ctx.audio.hit()
      this.shake = Math.min(1, Math.max(this.shake, h.impact / 900))
      const wx = toWorldX(h.x)
      const wz = toWorldZ(h.y)
      this.particles.spawnSparks(wx, ICE_TOP + 0.9, wz, h.dashed ? 0xffd23f : 0xd8f6ff, h.dashed ? 14 : 8)
      this.scene3d.iceBurst(wx, wz, h.dashed ? 10 : 5)
      this.scene3d.ripple(wx, wz, h.dashed ? 0xffd23f : 0xffffff, 0.3, h.dashed ? 2.4 : 1.6, 0.28)
      this.hitUntil.set(h.a, now + 0.3)
      this.hitUntil.set(h.b, now + 0.3)
    }

    // 落水淘汰
    for (const f of res.falls) {
      const victim = this.ctx.player(f.playerId)
      const killer = f.killerId ? this.ctx.player(f.killerId) : undefined
      const ip = this.logic.players.get(f.playerId)!
      this.ctx.audio.fail()
      this.shake = Math.min(1, this.shake + 0.5)

      // 往外滑出並掉進海裡
      let vx = ip.vx * S * 0.55
      let vz = ip.vy * S * 0.55
      const sp = Math.hypot(vx, vz)
      const ox = toWorldX(f.x)
      const oz = toWorldZ(f.y)
      const od = Math.hypot(ox, oz) || 1
      if (sp < 2) {
        vx = (ox / od) * 2.2
        vz = (oz / od) * 2.2
      } else if (sp > 5) {
        vx *= 5 / sp
        vz *= 5 / sp
      }
      this.falls.set(f.playerId, { x: ox, z: oz, vx, vz, t: 0, splashed: false, spin: this.ctx.random() < 0.5 ? -4 : 4 })
      this.chars.get(f.playerId)?.setAnimation('fall', 1.3)
      this.scene3d.breakEdge(this.logic.iceRadius * S, 2)

      const label = killer ? `💥 ${killer.name} 撞落 ${victim?.name ?? ''}！` : `💦 ${victim?.name ?? ''} 落水淘汰！`
      this.popups.push({
        pos: new THREE.Vector3(ox, ICE_TOP + 2.4, oz),
        text: label,
        color: killer ? '#ffd23f' : '#8be0ff',
        at: now,
      })

      this.sendImmediate(f.playerId, {
        locked: true,
        prompt: killer ? `💦 被 ${killer.name} 撞下水了！觀戰中…` : '💦 落水淘汰！觀戰中…',
        score: `⏱ 存活 ${f.survived.toFixed(1)} 秒`,
      })

      if (f.killerId) {
        const kp = this.logic.players.get(f.killerId)
        if (kp && kp.alive) {
          this.ctx.audio.beep(980, 0.14, 'triangle', 0.2)
          this.sendThrottled(f.killerId, {
            prompt: `💥 漂亮！把 ${victim?.name ?? '對手'} 撞下水！+2`,
            score: `🧊 存活中 · 💥×${kp.knockouts}`,
          })
        }
      }
    }

    // 冰台縮小時邊緣冰塊碎裂
    if (now > SHRINK_DELAY && this.logic.iceRadius > 140) {
      this.chunkAccum += dt
      if (this.chunkAccum >= 0.18) {
        this.chunkAccum = 0
        this.scene3d.breakEdge(this.logic.iceRadius * S, 1)
      }
    }
  }

  private syncPlayers(dt: number, now: number) {
    for (const rp of this.ctx.players) {
      const ip = this.logic.players.get(rp.id)!
      const ch = this.chars.get(rp.id)
      const rig = this.scene3d.rigs.get(rp.id)
      if (!ch || !rig) continue

      if (!ip.alive) {
        rig.base.visible = false
        this.updateFall(rp.id, ch, dt)
        ch.update(dt)
        continue
      }

      const wx = toWorldX(ip.x)
      const wz = toWorldZ(ip.y)
      const facing = Math.atan2(ip.dirX, ip.dirY)
      ch.root.position.set(wx, ICE_TOP, wz)
      ch.setFacing(facing)

      const speed = Math.hypot(ip.vx, ip.vy)
      if ((this.hitUntil.get(rp.id) ?? -1) > now) ch.setAnimation('hit', 1.2)
      else if (ip.dashTimer > 0) ch.setAnimation('attack', 1.5)
      else if (speed > 60) ch.setAnimation('run', 0.7 + speed / 380)
      else ch.setAnimation('idle', 1)
      ch.update(dt)

      rig.base.visible = true
      rig.base.position.set(wx, ICE_TOP, wz)
      rig.base.rotation.y = facing
      const dashing = ip.dashTimer > 0
      rig.dashGlow.visible = dashing
      rig.arrow.position.z = dashing ? 1.45 : 1.25
      rig.arrowMat.color.setHex(dashing ? 0xffd23f : 0xffffff)
      rig.arrowMat.emissive.setHex(dashing ? 0xffb300 : 0xffffff)
      rig.ringMat.emissiveIntensity = ip.dashCd <= 0 ? 0.45 + 0.2 * Math.sin(now * 7) : 0.12
    }
  }

  private updateFall(id: string, ch: three.PartyCharacter, dt: number) {
    const f = this.falls.get(id)
    if (!f) {
      ch.root.visible = false
      return
    }
    f.t += dt
    const t = f.t
    const decay = (1 - Math.exp(-2.2 * t)) / 2.2
    const x = f.x + f.vx * decay
    const z = f.z + f.vz * decay
    let y = ICE_TOP + 3.2 * t - 12 * t * t
    if (!f.splashed && y <= 0.05) {
      f.splashed = true
      this.scene3d.splash(x, z)
      this.ctx.audio.beep(160, 0.18, 'sine', 0.12)
    }
    if (f.splashed) y = Math.max(-3, y)
    ch.root.position.set(x, y, z)
    ch.root.rotation.y += f.spin * dt
    ch.root.rotation.x = Math.min(1.1, t * 2.4)
    ch.root.visible = t < 1.3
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
    this.scene3d.rigs.forEach((r) => (r.base.visible = false))
    const ranks = this.currentRanks(true)
    this.scene3d.podium.placeCharacters(ranks, this.chars, this.particles)
    const o = this.scene3d.podium.group.position
    this.engine.sun.position.set(o.x + 16, 30, o.z + 18)
    this.engine.sun.target.position.copy(o)
  }

  private updateIntroCamera(dt: number) {
    const target = this.scene3d.cameraFor(ICE_R0)
    const p = Math.min(1, this.preTime / 2.4)
    const ease = 1 - Math.pow(1 - p, 3)
    this.camPos.lerpVectors(this.scene3d.introPos, target.pos, ease)
    this.camLook.lerpVectors(this.scene3d.introLook, target.look, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number, now: number) {
    const target = this.scene3d.cameraFor(this.logic.iceRadius * S)
    const k = Math.min(1, dt * 3)
    this.camPos.lerp(target.pos, k)
    this.camLook.lerp(target.look, k)
    const amp = this.shake * 0.35
    this.engine.camera.position.set(
      this.camPos.x + Math.sin(now * 73) * amp,
      this.camPos.y + Math.cos(now * 89) * amp,
      this.camPos.z,
    )
    this.engine.camera.lookAt(this.camLook)
  }

  private statLabel(ip: IcePlayer): string {
    if (!ip.alive) return `💦${(ip.eliminatedAt ?? 0).toFixed(1)}s`
    if (ip.knockouts > 0) return `💥${ip.knockouts}`
    return ip.dashCd <= 0 ? '⚡就緒' : '🧊存活'
  }

  private currentRanks(final = false): three.RankItem[] {
    const stats: Record<string, string> = {}
    const det = final ? this.logic.details() : null
    for (const p of this.ctx.players) {
      const ip = this.logic.players.get(p.id)!
      stats[p.id] = det ? det[p.id] : this.statLabel(ip)
    }
    return three.rankByScores(this.ctx.players, this.logic.scores(), stats)
  }

  private project(v: THREE.Vector3) {
    this.tmp.copy(v).project(this.engine.camera)
    return { x: ((this.tmp.x + 1) / 2) * 1920, y: ((1 - this.tmp.y) / 2) * 1080, behind: this.tmp.z > 1 }
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '冰原推推樂頒獎典禮', this.ctx.players, this.currentRanks(true), width, height)
      return
    }

    const t = this.now
    const n = this.ctx.players.length

    // 角色頭上的衝撞冷卻小圓環
    if (this.started) {
      for (const rp of this.ctx.players) {
        const ip = this.logic.players.get(rp.id)!
        if (!ip.alive || ip.dashCd <= 0) continue
        const s = this.project(this.tmp.set(toWorldX(ip.x), ICE_TOP + 3.35, toWorldZ(ip.y)))
        if (s.behind) continue
        const ratio = 1 - ip.dashCd / this.logic.dashCooldownMs
        g.lineWidth = 6
        g.strokeStyle = 'rgba(12, 40, 70, 0.55)'
        g.beginPath()
        g.arc(s.x, s.y, 13, 0, Math.PI * 2)
        g.stroke()
        g.strokeStyle = '#4cc9f0'
        g.beginPath()
        g.arc(s.x, s.y, 13, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2)
        g.stroke()
      }
    }

    // 漂浮事件文字
    for (const pp of this.popups) {
      const k = (t - pp.at) / POPUP_SEC
      const s = this.project(pp.pos)
      g.globalAlpha = Math.max(0, 1 - k)
      draw.text(g, pp.text, draw.clamp(s.x, 260, 1660), draw.clamp(s.y - k * 55, 150, 930), 36, pp.color)
      g.globalAlpha = 1
    }

    // 頂部：倒數條＋左上存活人數
    draw.timerBar(g, this.ctx.duration - t, this.ctx.duration)
    draw.roundRect(g, 36, 22, 300, 50, 25, 'rgba(6, 28, 48, 0.72)', 'rgba(155, 225, 255, 0.6)', 2.5)
    draw.text(g, `🧊 存活 ${this.logic.aliveCount()} / ${n} 人`, 186, 48, 26, '#e6f9ff')

    // 冰台縮小警告
    if (this.started && t > SHRINK_DELAY) {
      draw.roundRect(g, 815, 82, 290, 46, 23, 'rgba(70, 16, 30, 0.7)', 'rgba(255, 130, 145, 0.7)', 2.5)
      draw.text(g, '⚠️ 浮冰持續縮小中！', 960, 106, 24, '#ffd4db')
    }

    if (!this.started) {
      draw.roundRect(g, 560, 150, 800, 96, 32, 'rgba(6, 28, 48, 0.82)', '#8be8ff', 4)
      draw.text(g, '滑行推擠・按「衝撞」把對手撞下浮冰！', 960, 198, 38, '#ffffff')
    }

    // 底部即時排名（含存活／淘汰狀態）
    three.drawHudRankBar(g, this.ctx.players, this.currentRanks(), width, height)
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

  getResult() {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return {
      scores: this.logic.scores(),
      details: this.logic.details(),
    }
  }

  destroy() {
    this.destroyed = true
    this.ctx.audio.stopBgm()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '059-ice-push',
  thumbnail: '🧊',
  instructions: ({ dashCooldownMs }) => [
    '用搖桿在光滑的浮冰上移動，冰面很滑會帶慣性！',
    `按「衝撞」鍵朝移動方向爆發衝刺，把對手狠狠撞飛（${dashCooldownMs ? `冷卻 ${dashCooldownMs / 1000} 秒` : '用完需冷卻'}）`,
    '浮冰會越來越小，中心超出冰台就會落水淘汰！活到最後（並撞落對手）拿最高分',
  ],
  controller: { type: 'joystick', actionButton: '衝撞' },
  scoring: { unit: '分' },
  create: (ctx) => new IcePushGame(ctx),
})
