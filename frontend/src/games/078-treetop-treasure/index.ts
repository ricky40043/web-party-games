import * as THREE from 'three'
import { defineGame, draw, three, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import {
  CROWN_LIFETIME,
  CROWN_VALUE,
  GOLD_VALUE,
  RUSH_TIME,
  TreetopTreasureLogic,
  WOOD_VALUE,
  type Treasure,
  type TreasureKind,
} from './logic'
import { buildTreetopScene, wx, wy, type ChestRig, type TreetopSceneRefs } from './scene3d'

interface FloatFx {
  x: number
  y: number
  text: string
  color: string
  at: number
  big: boolean
}

interface RingFx {
  x: number
  y: number
  color: string
  at: number
  maxR: number
}

interface OpenFx {
  rig: ChestRig
  at: number
}

const PODIUM_SEC = 5.5
/** 角色縮放：身高約為判定直徑 */
const CLIMBER_SCALE = 0.74
/** jump 動畫會把身體抬高約 0.55（角色單位），空中時扣回來讓腳底對齊判定 */
const JUMP_BODY_LIFT = 0.55 * CLIMBER_SCALE

class TreetopTreasure implements MiniGame {
  private logic!: TreetopTreasureLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: TreetopSceneRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private ended = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null
  private endCalled = false

  private floats: FloatFx[] = []
  private rings: RingFx[] = []
  private opens: OpenFx[] = []
  private rushBannerUntil = -1
  private crownBannerUntil = -1
  private chestRigs = new Map<number, ChestRig>()
  private chestPool: Record<TreasureKind, ChestRig[]> = { wood: [], gold: [], crown: [] }

  private dirty = new Set<string>()
  private lastSent = new Map<string, number>()
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private projVec = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new TreetopTreasureLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.maxJumps,
    )

    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x38bdf8,
      skyBottom: 0xe0f2fe,
      fogColor: 0xd8f0ff,
      fogNear: 60,
      fogFar: 160,
      fov: 40,
    })
    this.scene3d = buildTreetopScene(this.ctx.random)
    this.engine.scene.add(this.scene3d.root)
    this.engine.sun.position.set(14, 40, 26)
    this.engine.sun.target.position.set(0, 7, 0)

    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.root.scale.setScalar(CLIMBER_SCALE)
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
    })

    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    this.camPos.copy(this.scene3d.introCamPos)
    this.camLook.copy(this.scene3d.introCamLook)
    this.applyCamera()
    this.syncWorld(0)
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
      this.scene3d.updateAmbient(dt, this.preTime, false)
      this.syncWorld(dt)
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  private prompt() {
    return this.logic.rush
      ? `✨ 樹冠尋寶狂潮！衝上高枝搶 🎁+${GOLD_VALUE} 與 👑+${CROWN_VALUE}！`
      : `左右移動並按「跳！」（落地前最多跳 ${this.logic.maxJumps} 次）搶 📦+${WOOD_VALUE} 🎁+${GOLD_VALUE} 👑+${CROWN_VALUE}`
  }

  start() {
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(122)
    this.ctx.sendToPlayers({ prompt: this.prompt(), locked: false, score: '0 分' })
  }

  onPlayerInput(input: PlayerInput) {
    const id = input.playerId
    const d = input.inputData ?? {}
    if (input.inputType === 'axis') {
      this.logic.setStick(id, Number(d.x) || 0, Number(d.y) || 0, this.started && !this.ended)
      return
    }
    if (!this.started || this.ended) return
    if (input.inputType === 'press' && (d.id === 'a' || d.id === undefined)) {
      this.logic.requestJump(id)
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const fxDt = Math.min(0.05, Math.max(0, dt))

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.updateAmbient(fxDt, now, false)
      this.scene3d.podium.updateCamera(this.engine.camera, fxDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(fxDt))
      this.particles.update(fxDt)
      if (elapsed >= PODIUM_SEC && !this.endCalled) {
        this.endCalled = true
        this.ctx.end()
      }
    } else if (this.started && !this.ended) {
      const ev = this.logic.step(dt, now)

      if (ev.rushStarted) {
        this.rushBannerUntil = now + 3.0
        this.ctx.audio.beep(660, 0.12, 'triangle', 0.18)
        this.ctx.after(0.14, () => this.ctx.audio.beep(880, 0.18, 'triangle', 0.2))
        this.ctx.sendToPlayers({ prompt: this.prompt() })
      }

      for (const j of ev.jumps) {
        if (j.isDouble) {
          this.ctx.audio.whoosh()
          this.particles.spawnSparks(wx(j.x), wy(j.y), 0.2, 0x95e06c, 6)
        } else {
          this.ctx.audio.beep(480, 0.055, 'sine', 0.11)
          this.particles.spawnDust(wx(j.x), wy(j.y), 0.2, 3)
        }
      }

      for (const cr of ev.crownsSpawned) {
        this.crownBannerUntil = now + 2.4
        this.ctx.audio.beep(988, 0.12, 'triangle', 0.17)
        this.ctx.after(0.12, () => this.ctx.audio.beep(1318, 0.18, 'sine', 0.18))
        this.rings.push({ x: cr.x, y: cr.y, color: '#ffd43b', at: now, maxR: 150 })
        this.particles.spawnSparks(wx(cr.x), wy(cr.y), 0.3, 0xffe066, 12)
      }

      for (const col of ev.collects) {
        const tr = col.treasure
        const hex = this.ctx.player(col.playerId)?.hex ?? '#ffd43b'
        const x3 = wx(tr.x)
        const y3 = wy(tr.y)
        if (tr.kind === 'crown') {
          this.ctx.audio.success()
          this.floats.push({ x: tr.x, y: tr.y - 20, text: `+${col.value} 👑`, color: '#ffe066', at: now, big: true })
          this.rings.push({ x: tr.x, y: tr.y, color: '#ffc12e', at: now, maxR: 165 })
          this.particles.spawnSparks(x3, y3, 0.3, 0xffd700, 20)
          this.particles.spawnConfetti(x3, y3, 0.3, 30)
        } else if (tr.kind === 'gold') {
          this.ctx.audio.beep(880, 0.08, 'triangle', 0.17)
          this.ctx.after(0.07, () => this.ctx.audio.beep(1174, 0.11, 'sine', 0.17))
          this.floats.push({ x: tr.x, y: tr.y - 16, text: `+${col.value} 🎁`, color: '#ffd43b', at: now, big: true })
          this.rings.push({ x: tr.x, y: tr.y, color: '#ffb703', at: now, maxR: 120 })
          this.particles.spawnSparks(x3, y3 + 0.2, 0.3, 0xffd166, 16)
        } else {
          this.ctx.audio.beep(720 + (tr.id % 5) * 45, 0.065, 'sine', 0.15)
          this.floats.push({ x: tr.x, y: tr.y - 12, text: `+${col.value}`, color: hex, at: now, big: false })
          this.rings.push({ x: tr.x, y: tr.y, color: '#f4a261', at: now, maxR: 86 })
          this.particles.spawnSparks(x3, y3 + 0.2, 0.3, 0xffe8a3, 10)
        }
        // 寶箱打開：蓋子掀開 + 金光柱（已計分，純特效）
        const rig = this.chestRigs.get(tr.id)
        if (rig) {
          this.chestRigs.delete(tr.id)
          this.opens.push({ rig, at: now })
        }
        this.dirty.add(col.playerId)
      }

      for (const id of this.dirty) {
        if (now - (this.lastSent.get(id) ?? -1) < 0.3) continue
        this.dirty.delete(id)
        this.lastSent.set(id, now)
        const sc = this.logic.players.get(id)?.score ?? 0
        this.ctx.sendToPlayers({ score: `${sc} 分` }, [id])
      }

      this.floats = this.floats.filter((f) => now - f.at < 0.9)
      this.rings = this.rings.filter((r) => now - r.at < 0.55)

      this.scene3d.updateAmbient(fxDt, now, this.logic.rush)
      this.syncWorld(fxDt)
      this.updatePlayCamera(fxDt)
      this.particles.update(fxDt)

      if (this.logic.isOver(now)) {
        this.ended = true
        this.enterPodium(now)
      }
    }

    this.engine.render()
    this.renderHud()
  }

  // ── 3D 同步 ──

  private acquireChest(kind: TreasureKind): ChestRig {
    const rig = this.chestPool[kind].pop() ?? this.scene3d.makeChest(kind)
    rig.group.visible = true
    rig.group.scale.setScalar(1)
    rig.lid?.rotation.set(0, 0, 0)
    rig.beam.visible = false
    if (!rig.group.parent) this.engine.scene.add(rig.group)
    return rig
  }

  private releaseChest(rig: ChestRig) {
    rig.group.visible = false
    this.chestPool[rig.kind].push(rig)
  }

  private placeChest(rig: ChestRig, tr: Treasure, t: number) {
    const age = t - tr.spawnedAt
    const pop = age < 0.28 ? 0.3 + 0.7 * Math.sin((age / 0.28) * (Math.PI / 2)) : 1
    const bob = tr.kind === 'crown' ? Math.sin(t * 3 + tr.id) * 0.08 : 0
    rig.group.position.set(wx(tr.x), wy(tr.y) + bob, 0)
    rig.group.scale.setScalar(pop)
    rig.spin.rotation.y = tr.kind === 'crown' ? t * 1.5 : Math.sin(t * 1.4 + tr.id) * 0.35
    if (tr.expiresAt !== null) {
      const left = tr.expiresAt - t
      rig.group.visible = !(left < 2.5 && Math.floor(t * 10) % 2 === 0)
    }
  }

  private syncWorld(dt: number) {
    const t = this.started ? this.now : this.preTime

    const alive = new Set<number>()
    for (const tr of this.logic.treasures) {
      alive.add(tr.id)
      let rig = this.chestRigs.get(tr.id)
      if (!rig) {
        rig = this.acquireChest(tr.kind)
        this.chestRigs.set(tr.id, rig)
      }
      this.placeChest(rig, tr, t)
    }
    for (const [id, rig] of this.chestRigs) {
      if (alive.has(id)) continue
      this.chestRigs.delete(id)
      this.releaseChest(rig)
    }

    this.opens = this.opens.filter((o) => {
      const age = t - o.at
      if (age > 0.7) {
        this.releaseChest(o.rig)
        return false
      }
      const k = age / 0.7
      if (o.rig.lid) o.rig.lid.rotation.x = -Math.min(1, k * 3) * 1.9
      if (o.rig.kind === 'crown') {
        o.rig.group.position.y += dt * 2
        o.rig.spin.rotation.y += dt * 12
      }
      o.rig.beam.visible = true
      o.rig.beamMat.opacity = (1 - k) * 0.75
      o.rig.beam.scale.set(1 + k * 0.6, 0.4 + k * 1.2, 1 + k * 0.6)
      o.rig.group.scale.setScalar(k > 0.6 ? Math.max(0.05, 1 - (k - 0.6) / 0.4) : 1)
      return true
    })

    this.ctx.players.forEach((p) => {
      const c = this.logic.players.get(p.id)
      const ch = this.chars.get(p.id)
      if (!c || !ch) return
      const feetY = wy(c.y + c.r)
      const air = !c.grounded
      ch.root.position.set(wx(c.x), air ? feetY - JUMP_BODY_LIFT : feetY, 0)
      ch.setFacing(c.facing > 0 ? Math.PI / 2 : -Math.PI / 2)
      const collectAge = t - c.lastCollectAt
      const bounce = collectAge < 0.2 ? 1 + Math.sin((collectAge / 0.2) * Math.PI) * 0.2 : 1
      ch.root.scale.setScalar(CLIMBER_SCALE * bounce)
      if (air) ch.setAnimation('jump', c.vy < 0 ? 1.3 : 0.8)
      else if (Math.abs(c.vx) > 40) ch.setAnimation('run', 0.6 + Math.min(1, Math.abs(c.vx) / 520) * 0.9)
      else ch.setAnimation('idle', 1)
      ch.update(dt)
    })
  }

  private enterPodium(now: number) {
    if (this.podiumStartAt !== null) return
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })
    this.chars.forEach((ch) => ch.root.scale.setScalar(1))
    this.scene3d.podium.placeCharacters(this.currentRanks(), this.chars, this.particles)
    const o = this.scene3d.podium.group.position
    this.engine.sun.position.set(o.x + 16, 30, o.z + 18)
    this.engine.sun.target.position.copy(o)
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

  private toScreen(x: number, y: number) {
    this.projVec.set(wx(x), wy(y), 0).project(this.engine.camera)
    return { x: (this.projVec.x + 1) * 0.5 * this.hud.width, y: (1 - this.projVec.y) * 0.5 * this.hud.height }
  }

  private pxScale() {
    const a = this.toScreen(100, 500)
    const b = this.toScreen(1100, 500)
    return (b.x - a.x) / 1000
  }

  private outlined(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string) {
    g.save()
    g.font = `900 ${size}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.lineWidth = 7
    g.strokeStyle = 'rgba(32,22,6,0.85)'
    g.strokeText(text, x, y)
    g.fillStyle = color
    g.fillText(text, x, y)
    g.restore()
  }

  private currentRanks(): three.RankItem[] {
    const details: Record<string, string> = {}
    for (const p of this.ctx.players) details[p.id] = `${this.logic.players.get(p.id)?.score ?? 0}分`
    return three.rankByScores(this.ctx.players, this.logic.scores(), details)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)
    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '樹頂尋寶頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }
    const t = this.started ? this.now : this.preTime
    const sc = this.pxScale()

    // 王冠倒數光環
    for (const tr of this.logic.treasures) {
      if (tr.kind !== 'crown' || tr.expiresAt === null) continue
      const ratio = Math.max(0, Math.min(1, (tr.expiresAt - t) / CROWN_LIFETIME))
      const c = this.toScreen(tr.x, tr.y)
      g.beginPath()
      g.arc(c.x, c.y, (tr.r + 12) * sc, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio)
      g.strokeStyle = '#ff9f1c'
      g.lineWidth = 6
      g.stroke()
    }

    // 光環
    for (const ring of this.rings) {
      const age = (t - ring.at) / 0.55
      if (age >= 1) continue
      const c = this.toScreen(ring.x, ring.y)
      g.save()
      g.globalAlpha = 1 - age
      g.beginPath()
      g.arc(c.x, c.y, (20 + age * ring.maxR) * sc, 0, Math.PI * 2)
      g.strokeStyle = ring.color
      g.lineWidth = Math.max(2, 10 * (1 - age))
      g.stroke()
      g.restore()
    }

    // 空中還能跳：角色外圈白色虛線提示
    for (const p of this.ctx.players) {
      const c = this.logic.players.get(p.id)
      if (!c || c.grounded || c.jumpsLeft <= 0) continue
      const s = this.toScreen(c.x, c.y)
      g.save()
      g.beginPath()
      g.arc(s.x, s.y, (c.r + 10) * sc, 0, Math.PI * 2)
      g.strokeStyle = 'rgba(255,255,255,0.8)'
      g.lineWidth = 3.5
      g.setLineDash([7, 5])
      g.stroke()
      g.restore()
    }

    // 飄浮得分
    for (const f of this.floats) {
      const age = (t - f.at) / 0.9
      const c = this.toScreen(f.x, f.y - age * 70)
      g.save()
      g.globalAlpha = Math.max(0, 1 - age * age)
      this.outlined(g, f.text, c.x, c.y, f.big ? 42 : 32, f.color)
      g.restore()
    }

    // 左上標題（避開右上主持人工具列）
    draw.roundRect(g, 24, 22, 610, 50, 25, 'rgba(25,45,22,0.8)', 'rgba(254,240,138,0.6)', 2)
    draw.text(g, `🌳 樹頂尋寶  📦+${WOOD_VALUE}  🎁+${GOLD_VALUE}  👑+${CROWN_VALUE}`, 329, 48, 23, '#ffffff', 'center', 800)
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

    // 王冠降臨 / 狂潮提示
    if (this.logic.rush) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 10)
      draw.roundRect(g, 770, 76, 380, 32, 16, `rgba(245, 158, 11, ${0.86 + pulse * 0.14})`, '#fef08a', 3)
      draw.text(g, '✨ 樹冠尋寶狂潮！寶箱王冠加倍熱鬧！', 960, 93, 19, '#ffffff', 'center', 900)
    } else if (t < this.crownBannerUntil) {
      const remain = this.crownBannerUntil - t
      g.save()
      g.globalAlpha = remain < 0.5 ? remain / 0.5 : 1
      draw.roundRect(g, 760, 76, 400, 34, 17, 'rgba(217, 119, 6, 0.92)', '#fef08a', 3)
      draw.text(g, `👑 閃耀樹冠王冠現身樹頂！+${CROWN_VALUE} 分`, 960, 94, 20, '#ffffff', 'center', 900)
      g.restore()
    }
    if (t < this.rushBannerUntil) {
      const remain = this.rushBannerUntil - t
      g.save()
      g.globalAlpha = remain < 0.6 ? remain / 0.6 : 1
      draw.roundRect(g, 560, 440, 800, 130, 32, 'rgba(217, 119, 6, 0.94)', '#fef08a', 6)
      draw.text(g, `✨ 最後 ${RUSH_TIME} 秒！樹冠尋寶狂潮！ ✨`, 960, 488, 46, '#ffffff', 'center', 900)
      draw.text(g, '金寶箱與樹冠王冠加速現身，快跳上樹頂！', 960, 538, 28, '#fef9c3', 'center', 700)
      g.restore()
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
    this.logic.onDisconnected(playerId)
  }

  onPlayerReconnected(playerId: string) {
    const sc = this.logic.players.get(playerId)?.score ?? 0
    this.ctx.sendToPlayers({ prompt: this.prompt(), locked: false, score: `${sc} 分` }, [playerId])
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
  gameId: '078-treetop-treasure',
  thumbnail: '🌳',
  instructions: ({ maxJumps }) => [
    maxJumps ? `左右移動，按「跳！」或往上推。落地前最多跳 ${maxJumps} 次。` : '左右移動，按「跳！」或往上推就能跳上樹枝。',
    `碰到寶箱就得分！木箱 +${WOOD_VALUE}，金箱 +${GOLD_VALUE}，王冠 +${CROWN_VALUE}。`,
    '時間到總分最高的人贏！',
  ],
  controller: { type: 'joystick', actionButton: '跳！' },
  scoring: { unit: '分' },
  create: (ctx) => new TreetopTreasure(ctx),
})
