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
import { CX, CY, KO_BONUS, LightWaveLogic, SHRINK_DELAY, SURVIVOR_BONUS, type WavePlayer } from './logic'
import { ARENA_R0, buildWaveScene, S, STAGE_TOP, toWorldX, toWorldZ, type WaveRig, type WaveSceneRefs } from './scene3d'

const SEND_GAP_MS = 320
const PODIUM_SEC = 3.0
const POPUP_SEC = 1.55
const WAVE_Y = 0.95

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
  spin: number
}

class LightWaveGame implements MiniGame {
  private logic!: LightWaveLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: WaveSceneRefs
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
  private attackUntil = new Map<string, number>()
  private waveRigs = new Map<number, WaveRig>()
  private seenWaves = new Set<number>()
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private tmp = new THREE.Vector3()
  private tmpColor = new THREE.Color()

  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()
  private prevReady = new Map<string, boolean>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new LightWaveLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    (this.ctx.options?.waveCooldownMs ?? 850) / 1000,
    )
    for (const p of this.ctx.players) this.prevReady.set(p.id, true)

    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x3b82f6,
      skyBottom: 0xe0e7ff,
      fogColor: 0xe0e7ff,
      fogNear: 60,
      fogFar: 180,
      fov: 42,
    })
    this.scene3d = buildWaveScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.scene3d.root)
    this.scene3d.setArenaRadius(ARENA_R0, 0)
    this.engine.sun.position.set(18, 36, 20)
    this.engine.sun.target.position.set(0, 0, 0)

    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
    })
    this.syncPlayers(0, 0)

    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    this.camPos.copy(this.scene3d.introPos)
    this.camLook.copy(this.scene3d.introLook)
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
      this.scene3d.setArenaRadius(ARENA_R0, this.preTime)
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
    this.ctx.audio.startBgm(138)
    this.ctx.sendToPlayers({
      prompt: '搖桿移動並瞄準，按「光波」擊飛對手出界！',
      score: '⚡ 光波就緒 · 擊落 0',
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

  private statusLabel(p: WavePlayer): string {
    const cd = p.waveCd <= 0 ? '⚡ 光波就緒' : `⏳ ${p.waveCd.toFixed(1)}s`
    return `${cd} · 擊落 ${p.waveKOs}`
  }

  private hexOf(id: string) {
    return this.tmpColor.set(this.ctx.player(id)?.hex ?? '#00f5ff').getHex()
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
      const wave = this.logic.fireWave(input.playerId, Math.max(0, (this.ctx.now() - this.ctx.inputTime(input)) / 1000))
      if (wave) {
        const p = this.logic.players.get(input.playerId)!
        this.prevReady.set(input.playerId, false)
        this.ctx.audio.whoosh()
        this.ctx.audio.beep(780, 0.08, 'triangle', 0.14)
        // 發射瞬間：槍口能量環＋火花，角色做出出拳動作
        const wx = toWorldX(wave.x)
        const wz = toWorldZ(wave.y)
        const color = this.hexOf(input.playerId)
        this.scene3d.ripple(wx, wz, color, 0.3, 1.6, 0.22, WAVE_Y)
        this.particles.spawnSparks(wx, WAVE_Y, wz, color, 5)
        this.attackUntil.set(input.playerId, this.now + 0.28)
        this.sendThrottled(input.playerId, {
          prompt: '⚡ 光波發射！閃避反擊！',
          score: this.statusLabel(p),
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
      this.handleEvents(res, now)
      this.scene3d.setArenaRadius(this.logic.arenaRadius * S, now)
      this.syncWaves(now)
      this.syncPlayers(safeDt, now)
      this.scene3d.updateAmbient(safeDt, now)
      this.particles.update(safeDt)
      this.updatePlayCamera(safeDt, now)
    } else {
      this.scene3d.updateAmbient(0, 0)
      this.chars.forEach((ch) => ch.update(0))
    }

    this.shake = Math.max(0, this.shake - safeDt * 2.6)
    this.popups = this.popups.filter((pp) => now - pp.at < POPUP_SEC)
    if (this.ctx.stage.closest('[data-media-capture]')) {
      this.engine.canvas.dataset.previewWave = JSON.stringify({
        radius: this.logic.arenaRadius,
        players: this.ctx.players.map(({ id }) => {
          const { x, y, vx, vy, alive } = this.logic.players.get(id)!
          return alive ? { x: x - CX, y: y - CY, vx, vy } : null
        }),
      })
    }
    this.engine.render()
    this.renderHud()
  }

  private handleEvents(res: ReturnType<LightWaveLogic['step']>, now: number) {
    // 冷卻完成通知手機
    for (const rp of this.ctx.players) {
      const p = this.logic.players.get(rp.id)!
      if (!p.alive) continue
      const ready = p.waveCd <= 0
      if (ready && !this.prevReady.get(rp.id)) {
        this.prevReady.set(rp.id, true)
        this.sendThrottled(rp.id, {
          prompt: '⚡ 光波充能完畢！瞄準對手發射！',
          score: this.statusLabel(p),
        })
      }
    }

    // 光波命中：擊退（邏輯）＋火花＋衝擊環
    for (const hit of res.waveHits) {
      const attacker = this.ctx.player(hit.attackerId)
      const victim = this.ctx.player(hit.victimId)
      this.ctx.audio.hit()
      this.ctx.audio.beep(520, 0.11, 'sawtooth', 0.14)
      this.shake = Math.min(1, Math.max(this.shake, 0.7))
      const wx = toWorldX(hit.x)
      const wz = toWorldZ(hit.y)
      const color = this.hexOf(hit.attackerId)
      this.particles.spawnSparks(wx, WAVE_Y, wz, color, 10)
      this.particles.spawnSparks(wx, WAVE_Y, wz, 0xffffff, 6)
      this.particles.spawnSparks(wx, WAVE_Y, wz, 0x00f5ff, 6)
      this.scene3d.ripple(wx, wz, color, 0.35, 3.0, 0.32)
      this.scene3d.ripple(wx, wz, 0xffffff, 0.2, 1.8, 0.2)

      const vp = this.logic.players.get(hit.victimId)
      if (vp && vp.alive) {
        this.sendThrottled(hit.victimId, {
          prompt: `💥 被 ${attacker?.name ?? '對手'} 的光波擊中！快往中央拉回！`,
          score: this.statusLabel(vp),
        })
      }
      const ap = this.logic.players.get(hit.attackerId)
      if (ap && ap.alive) {
        this.sendThrottled(hit.attackerId, {
          prompt: `🎯 光波命中 ${victim?.name ?? '對手'}！繼續追擊！`,
          score: this.statusLabel(ap),
        })
      }
    }

    // 玩家互撞輕微火花
    for (const col of res.collisions) {
      if (col.impact > 120) {
        this.ctx.audio.beep(260, 0.05, 'triangle', 0.1)
        this.shake = Math.min(1, Math.max(this.shake, col.impact / 1100))
      }
      const wx = toWorldX(col.x)
      const wz = toWorldZ(col.y)
      this.scene3d.ripple(wx, wz, 0xe0f7ff, 0.2, 1.3, 0.22)
      this.particles.spawnSparks(wx, 0.8, wz, 0xaef0ff, 4)
    }

    // 淘汰：滑出舞台邊緣墜入雲海
    for (const el of res.eliminations) {
      const victim = this.ctx.player(el.playerId)
      const killer = el.killerId ? this.ctx.player(el.killerId) : undefined
      const vp = this.logic.players.get(el.playerId)!
      this.ctx.audio.fail()
      this.shake = Math.min(1, this.shake + 0.55)

      const ox = toWorldX(el.x)
      const oz = toWorldZ(el.y)
      let vx = vp.fallVx * S * 0.55
      let vz = vp.fallVy * S * 0.55
      const sp = Math.hypot(vx, vz)
      const od = Math.hypot(ox, oz) || 1
      if (sp < 2) {
        vx = (ox / od) * 2.5
        vz = (oz / od) * 2.5
      } else if (sp > 7) {
        vx *= 7 / sp
        vz *= 7 / sp
      }
      this.falls.set(el.playerId, { x: ox, z: oz, vx, vz, t: 0, spin: this.ctx.random() < 0.5 ? -7.5 : 7.5 })
      this.chars.get(el.playerId)?.setAnimation('fall', 1.4)
      this.scene3d.shards(ox, 0.6, oz, 22)
      this.scene3d.ripple(ox, oz, killer ? 0xff5ca8 : 0xff7b7b, 0.4, 3.6, 0.6)

      const label = killer ? `⚡ ${killer.name} 擊落 ${victim?.name ?? ''}！+${KO_BONUS}` : `💫 ${victim?.name ?? ''} 墜落舞台！`
      this.popups.push({ pos: new THREE.Vector3(ox, 2.6, oz), text: label, color: killer ? '#ffd23f' : '#ff8ba7', at: now })

      this.sendImmediate(el.playerId, {
        locked: true,
        prompt: killer
          ? `💫 被 ${killer.name} 的光波擊落！存活 ${el.survived.toFixed(1)} 秒`
          : `💫 墜出能量舞台！存活 ${el.survived.toFixed(1)} 秒`,
        score: `已淘汰 · ⏱ ${el.survived.toFixed(1)} 秒`,
      })

      if (el.killerId) {
        const kp = this.logic.players.get(el.killerId)
        if (kp && kp.alive) {
          this.ctx.audio.beep(1040, 0.16, 'triangle', 0.22)
          this.sendThrottled(el.killerId, {
            prompt: `⚡ 漂亮擊落 ${victim?.name ?? '對手'}！+${KO_BONUS} 分`,
            score: this.statusLabel(kp),
          })
        }
      }
    }
  }

  /** 把邏輯裡的光波對應到 3D 光波池 */
  private syncWaves(now: number) {
    this.seenWaves.clear()
    for (const w of this.logic.waves) this.seenWaves.add(w.id)
    this.waveRigs.forEach((rig, id) => {
      if (!this.seenWaves.has(id)) {
        rig.group.visible = false
        rig.waveId = null
        this.waveRigs.delete(id)
      }
    })
    for (const w of this.logic.waves) {
      let rig = this.waveRigs.get(w.id)
      if (!rig) {
        rig = this.scene3d.wavePool.find((r) => r.waveId === null)
        if (!rig) continue
        rig.waveId = w.id
        this.waveRigs.set(w.id, rig)
        const color = this.hexOf(w.ownerId)
        rig.shellMat.color.setHex(color)
        rig.trailMat.color.setHex(color)
        rig.glowMat.color.setHex(color)
        rig.coreMat.emissive.setHex(0xffffff).lerp(this.tmpColor.setHex(color), 0.25)
        rig.group.visible = true
      }
      rig.group.position.set(toWorldX(w.x), WAVE_Y, toWorldZ(w.y))
      rig.group.rotation.y = Math.atan2(w.dirX, w.dirY)
      const pulse = 1 + 0.12 * Math.sin(now * 40 + w.id)
      rig.shell.scale.setScalar(pulse)
      const grow = Math.min(1, w.age * 7)
      rig.group.children[0].scale.set(1, 1, grow)
    }
  }

  private syncPlayers(dt: number, now: number) {
    for (const rp of this.ctx.players) {
      const p = this.logic.players.get(rp.id)!
      const ch = this.chars.get(rp.id)
      const rig = this.scene3d.rigs.get(rp.id)
      if (!ch || !rig) continue

      if (!p.alive) {
        rig.base.visible = false
        this.updateFall(rp.id, ch, dt)
        ch.update(dt)
        continue
      }

      const wx = toWorldX(p.x)
      const wz = toWorldZ(p.y)
      const facing = Math.atan2(p.dirX, p.dirY)
      ch.root.position.set(wx, STAGE_TOP, wz)
      ch.setFacing(facing)
      const speed = Math.hypot(p.vx, p.vy)
      if (p.hitFlashTimer > 0) ch.setAnimation('hit', 1.3)
      else if ((this.attackUntil.get(rp.id) ?? -1) > now) ch.setAnimation('attack', 1.6)
      else if (speed > 50) ch.setAnimation('run', 0.7 + speed / 400)
      else ch.setAnimation('idle', 1)
      ch.update(dt)

      const ready = p.waveCd <= 0
      rig.base.visible = true
      rig.base.position.set(wx, STAGE_TOP, wz)
      rig.base.rotation.y = facing
      rig.aim.visible = ready
      rig.arrowMat.color.setHex(ready ? 0xffd23f : 0xbfc7d5)
      rig.arrowMat.emissive.setHex(ready ? 0xffd23f : 0x000000)
      rig.ringMat.emissiveIntensity = p.hitFlashTimer > 0 ? 1.4 : ready ? 0.45 + 0.25 * Math.sin(now * 7) : 0.15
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
    f.x += f.vx * dt
    f.z += f.vz * dt
    const y = STAGE_TOP + 2.2 * t - 11 * t * t
    ch.root.position.set(f.x, y, f.z)
    ch.root.rotation.y += f.spin * dt
    ch.root.rotation.x = Math.min(1.4, t * 2)
    ch.root.visible = t < 1.4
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
    this.scene3d.wavePool.forEach((r) => {
      r.group.visible = false
      r.waveId = null
    })
    this.waveRigs.clear()
    this.scene3d.podium.placeCharacters(this.currentRanks(true), this.chars, this.particles)
    const o = this.scene3d.podium.group.position
    this.engine.sun.position.set(o.x + 16, 30, o.z + 18)
    this.engine.sun.target.position.copy(o)
  }

  private updateIntroCamera(dt: number) {
    const target = this.scene3d.cameraFor(ARENA_R0)
    const p = Math.min(1, this.preTime / 2.4)
    const ease = 1 - Math.pow(1 - p, 3)
    this.camPos.lerpVectors(this.scene3d.introPos, target.pos, ease)
    this.camLook.lerpVectors(this.scene3d.introLook, target.look, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number, now: number) {
    const target = this.scene3d.cameraFor(this.logic.arenaRadius * S)
    const k = Math.min(1, dt * 3)
    this.camPos.lerp(target.pos, k)
    this.camLook.lerp(target.look, k)
    const amp = this.shake * 0.38
    this.engine.camera.position.set(this.camPos.x + Math.sin(now * 83) * amp, this.camPos.y + Math.cos(now * 97) * amp, this.camPos.z)
    this.engine.camera.lookAt(this.camLook)
  }

  private currentRanks(final = false): three.RankItem[] {
    const stats: Record<string, string> = {}
    const det = final ? this.logic.details() : null
    for (const rp of this.ctx.players) {
      const p = this.logic.players.get(rp.id)!
      stats[rp.id] = det ? det[rp.id] : p.alive ? `⚡擊落${p.waveKOs}` : `⏱${(p.eliminatedAt ?? 0).toFixed(1)}s`
    }
    return three.rankByScores(this.ctx.players, this.logic.scores(), stats)
  }

  private project(v: THREE.Vector3) {
    this.tmp.copy(v).project(this.engine.camera)
    return { x: ((this.tmp.x + 1) / 2) * 1920, y: ((1 - this.tmp.y) / 2) * 1080 }
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '光波對決頒獎典禮', this.ctx.players, this.currentRanks(true), width, height)
      return
    }
    const t = this.now
    const n = this.ctx.players.length

    // 頭上光波充能圈
    if (this.started) {
      for (const rp of this.ctx.players) {
        const p = this.logic.players.get(rp.id)!
        if (!p.alive || p.waveCd <= 0) continue
        const s = this.project(this.tmp.set(toWorldX(p.x), STAGE_TOP + 3.35, toWorldZ(p.y)))
        const ratio = 1 - p.waveCd / this.logic.waveCooldownMs
        g.lineWidth = 6
        g.strokeStyle = 'rgba(10, 12, 34, 0.6)'
        g.beginPath()
        g.arc(s.x, s.y, 13, 0, Math.PI * 2)
        g.stroke()
        g.strokeStyle = '#00f5ff'
        g.beginPath()
        g.arc(s.x, s.y, 13, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2)
        g.stroke()
      }
    }

    // 漂浮戰報
    for (const pp of this.popups) {
      const k = (t - pp.at) / POPUP_SEC
      const s = this.project(pp.pos)
      g.globalAlpha = Math.max(0, 1 - k)
      draw.text(g, pp.text, draw.clamp(s.x, 260, 1660), draw.clamp(s.y - k * 64, 150, 930), 36, pp.color)
      g.globalAlpha = 1
    }

    draw.timerBar(g, this.ctx.duration - t, this.ctx.duration)

    // 左上：存活人數＋規則（右上留給主持人工具列）
    draw.roundRect(g, 36, 20, 430, 46, 23, 'rgba(12, 12, 42, 0.78)', 'rgba(0, 245, 255, 0.6)', 2.5)
    draw.text(g, `⚡ 按「光波」擊退對手 · 擊落 +${KO_BONUS} 分`, 251, 43, 22, '#b8faff')
    draw.roundRect(g, 36, 74, 430, 46, 23, 'rgba(12, 12, 42, 0.78)', 'rgba(255, 92, 168, 0.6)', 2.5)
    draw.text(g, `🔴 舞台持續縮小 · 活到最後 +${SURVIVOR_BONUS} 分`, 251, 97, 22, '#ffc2df')
    draw.roundRect(g, 36, 128, 240, 44, 22, 'rgba(12, 12, 42, 0.78)', 'rgba(255,255,255,0.35)', 2)
    draw.text(g, `🧍 存活 ${this.logic.aliveCount()} / ${n}`, 156, 150, 22, '#ffffff')

    if (this.started && t > SHRINK_DELAY) {
      draw.roundRect(g, 815, 82, 290, 44, 22, 'rgba(70, 16, 40, 0.72)', 'rgba(255, 92, 168, 0.7)', 2.5)
      draw.text(g, '⚠️ 舞台縮小中！', 960, 104, 24, '#ffd4e6')
    }

    if (!this.started) {
      draw.roundRect(g, 480, 190, 960, 96, 32, 'rgba(10, 10, 38, 0.88)', '#00f5ff', 4)
      draw.text(g, '瞄準對手發射光波擊飛出界・活到最後拿大獎！', 960, 238, 37, '#ffffff')
    }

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
  gameId: '081-light-wave',
  thumbnail: '⚡',
  instructions: [
    '用搖桿移動並決定面朝方向，按「光波」（冷卻 0.85 秒）朝前方發射高速發光能量波！',
    '被光波擊中的對手會受到強力擊退；把對手擊飛出圓形能量舞台即淘汰，每次光波擊落額外 +3 分！',
    '圓形舞台會隨時間不斷縮小，撐滿 60 秒或成為最後唯一倖存者再拿 +10 分！',
  ],
  controller: { type: 'joystick', actionButton: '光波' },
  scoring: { unit: '分' },
  create: (ctx) => new LightWaveGame(ctx),
})
