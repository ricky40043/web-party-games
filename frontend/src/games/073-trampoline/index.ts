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
  COLLECTIBLE_SLOTS,
  MAX_LEVEL,
  TrampolineLogic,
  getTimingZone,
  type JumperState,
  type TrampolineEvent,
} from './logic'
import {
  BED_R,
  BED_Y,
  CHEST,
  HEIGHT_SCALE,
  MAX_DIP,
  buildTrampolineScene,
  type TrampolineSceneRefs,
} from './scene3d'

interface FloatingText {
  playerId: string
  worldY: number
  text: string
  color: string
  size: number
  age: number
  life: number
}

const PODIUM_SEC = 5.5
const PHONE_THROTTLE_SEC = 0.35
const LEVEL_COLORS = ['#64748b', '#38bdf8', '#3ddc84', '#facc15', '#fb923c', '#ff5ca8', '#ffd700']

class TrampolineGame implements MiniGame {
  private logic!: TrampolineLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: TrampolineSceneRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D

  private started = false
  private paused = false
  private destroyed = false
  private now = 0
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null
  private endCalled = false

  private floats: FloatingText[] = []
  private lastSentAt = new Map<string, number>()
  private prevPhase = new Map<string, JumperState['phase']>()
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private camLift = 0
  private projVec = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new TrampolineLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
      this.ctx.options?.crownPoints,
    )

    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x1d6fd8,
      skyBottom: 0xbfe6ff,
      fogColor: 0xcfeaff,
      fogNear: 70,
      fogFar: 200,
      fov: 40,
    })
    this.scene3d = buildTrampolineScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.scene3d.root)
    this.engine.sun.position.set(18, 34, 24)
    this.engine.sun.target.position.set(0, 2, 0)

    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const rig = this.scene3d.rigs.get(p.id)
      ch.root.position.set(rig?.x ?? 0, BED_Y, 0)
      ch.setFacing(0)
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
    })

    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    this.camPos.copy(this.scene3d.introCamPos)
    this.camLook.copy(this.scene3d.introCamLook)
    this.applyCamera()
    this.syncScene(0)
    this.engine.render()
    this.renderHud()

    // 倒數期間：開場運鏡 + 角色在床上 idle
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      const p = Math.min(1, this.preTime / 2.4)
      const ease = 1 - Math.pow(1 - p, 3)
      this.camPos.lerpVectors(this.scene3d.introCamPos, this.scene3d.camPos, ease)
      this.camLook.lerpVectors(this.scene3d.introCamLook, this.scene3d.camLook, ease)
      this.applyCamera()
      this.scene3d.updateAmbient(dt, this.preTime)
      this.syncScene(dt)
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    this.paused = false
    this.lastSentAt.clear()
    for (const p of this.ctx.players) this.lastSentAt.set(p.id, -1)
    this.ctx.audio.go()
    this.ctx.audio.startBgm(128)
    this.ctx.sendToPlayers({
      prompt: '落到彈跳床發綠光時按「彈跳！」累積高度，越高分越高！',
      locked: false,
      score: '0 分 · Lv.1',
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
    if (!this.started || this.paused || this.logic.ended) return
    if (input.inputType !== 'press') return
    const ev = this.logic.press(input.playerId, Math.min(0.5, Math.max(0, (this.ctx.now() - this.ctx.inputTime(input)) / 1000)))
    if (ev) this.handleEvent(ev)
  }

  onPlayerDisconnected(playerId: string) {
    this.logic.setDisconnected(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.setReconnected(playerId)
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.updateAmbient(safeDt, now)
      this.scene3d.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC && !this.endCalled) {
        this.endCalled = true
        this.ctx.end()
      }
    } else if (this.started && !this.paused) {
      const events = this.logic.step(dt)
      for (const ev of events) this.handleEvent(ev)
      this.updateFloats(safeDt)

      if (this.logic.ended || now >= this.ctx.duration) {
        this.logic.ended = true
        this.enterPodium(now)
      } else {
        this.scene3d.updateAmbient(safeDt, now)
        this.syncScene(safeDt)
        this.updatePlayCamera(safeDt)
        this.particles.update(safeDt)
      }
    }

    this.engine.render()
    this.renderHud()
  }

  // ── 事件 ──

  private laneX(playerId: string) {
    return this.scene3d.rigs.get(playerId)?.x ?? 0
  }

  private handleEvent(ev: TrampolineEvent) {
    const j = this.logic.getJumper(ev.playerId)
    if (!j) return
    const x = this.laneX(ev.playerId)

    if (ev.type === 'judge') {
      if (ev.judgment === 'perfect') {
        this.ctx.audio.beep(780 + ev.level * 55, 0.09, 'triangle', 0.16)
        this.floats.push({ playerId: ev.playerId, worldY: 0.9, text: ev.level >= MAX_LEVEL ? '✨ 完美 MAX!' : '✨ 完美 +2階!', color: '#3ddc84', size: 34, age: 0, life: 0.85 })
        this.particles.spawnSparks(x, BED_Y + 0.1, 0, 0x3ddc84, 12)
        this.syncPhone(j, `✨ 完美！目前 Lv.${j.level}`)
      } else if (ev.judgment === 'good') {
        this.ctx.audio.beep(560 + ev.level * 40, 0.08, 'sine', 0.14)
        this.floats.push({ playerId: ev.playerId, worldY: 0.9, text: ev.level >= MAX_LEVEL ? '👍 良好 MAX!' : '👍 良好 +1階', color: '#4cc9f0', size: 30, age: 0, life: 0.75 })
        this.particles.spawnSparks(x, BED_Y + 0.1, 0, 0x4cc9f0, 7)
        this.syncPhone(j, `👍 良好！目前 Lv.${j.level}`)
      } else {
        this.ctx.audio.beep(200, 0.12, 'sawtooth', 0.12)
        this.floats.push({ playerId: ev.playerId, worldY: Math.max(1.2, j.y), text: '💦 失誤 降回Lv.1', color: '#ff5c5c', size: 28, age: 0, life: 0.85 })
        this.syncPhone(j, '💦 太早或亂按！高度降回 Lv.1')
      }
    } else if (ev.type === 'bounce') {
      if (ev.level >= 4) {
        this.ctx.audio.whoosh()
        this.particles.spawnSparks(x, BED_Y + 0.2, 0, new THREE.Color(LEVEL_COLORS[ev.level]).getHex(), 8)
      }
    } else if (ev.type === 'collect') {
      const wy = BED_Y + CHEST + ev.y * HEIGHT_SCALE
      if (ev.kind === 'crown') {
        this.ctx.audio.success()
        this.particles.spawnSparks(x, wy, 0, 0xffd700, 18)
        this.particles.spawnConfetti(x, wy, 0, 24)
      } else if (ev.kind === 'gold') {
        this.ctx.audio.beep(980, 0.1, 'triangle', 0.16)
        this.particles.spawnSparks(x, wy, 0, 0xffd84d, 12)
      } else {
        this.ctx.audio.beep(ev.kind === 'silver' ? 760 : 620, 0.07, 'sine', 0.13)
        this.particles.spawnSparks(x, wy, 0, ev.kind === 'silver' ? 0xdbeafe : 0xe08a4b, 8)
      }
      this.floats.push({
        playerId: ev.playerId,
        worldY: ev.y + 0.3,
        text: ev.kind === 'crown' ? `👑 +${ev.points}!` : `⭐ +${ev.points}`,
        color: ev.kind === 'crown' ? '#ffdf3b' : ev.kind === 'gold' ? '#ffd84d' : ev.kind === 'silver' ? '#e2f1ff' : '#e08a4b',
        size: ev.kind === 'crown' ? 40 : ev.kind === 'gold' ? 34 : 30,
        age: 0,
        life: 0.85,
      })
      this.syncPhone(j)
    }
  }

  private syncPhone(j: JumperState, prompt?: string, force = false) {
    const last = this.lastSentAt.get(j.id) ?? -1
    if (!force && this.now - last < PHONE_THROTTLE_SEC) return
    this.lastSentAt.set(j.id, this.now)
    this.ctx.sendToPlayers({ ...(prompt ? { prompt } : {}), score: `${j.score} 分 · Lv.${j.level}` }, [j.id])
  }

  private sendFinalPhoneStates() {
    for (const j of this.logic.jumpers) {
      this.ctx.sendToPlayers(
        { prompt: `⏰ 時間到！總分 ${j.score} 分（最高 Lv.${j.maxLevelReached}）`, locked: true, score: `${j.score} 分` },
        [j.id],
      )
    }
  }

  private updateFloats(dt: number) {
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i]
      f.age += dt
      f.worldY += dt * 1.15
      if (f.age >= f.life) this.floats.splice(i, 1)
    }
  }

  private enterPodium(now: number) {
    if (this.podiumStartAt !== null) return
    this.podiumStartAt = now
    this.sendFinalPhoneStates()
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.chars.forEach((ch) => ch.root.scale.set(1, 1, 1))
    this.scene3d.podium.placeCharacters(this.currentRanks(), this.chars, this.particles)
    const o = this.scene3d.podium.group.position
    this.engine.sun.position.set(o.x + 16, 30, o.z + 18)
    this.engine.sun.target.position.copy(o)
  }

  // ── 3D 同步 ──

  private syncScene(dt: number) {
    let maxY = 0
    this.ctx.players.forEach((p) => {
      const j = this.logic.getJumper(p.id)
      const rig = this.scene3d.rigs.get(p.id)
      const ch = this.chars.get(p.id)
      if (!j || !rig || !ch) return
      if (j.y > maxY) maxY = j.y

      // 床面：落下時凹陷（bedDip），彈起瞬間給一個往上鼓起再回穩的彈簧回彈
      const prev = this.prevPhase.get(p.id)
      if (prev === 'bed' && j.phase === 'air') {
        rig.rebound = -0.08
        rig.reboundVel = -2.6 - j.level * 0.35
      }
      this.prevPhase.set(p.id, j.phase)
      if (j.phase === 'bed') {
        rig.rebound = 0
        rig.reboundVel = 0
      } else {
        // 阻尼彈簧回到平面
        rig.reboundVel += (-rig.rebound * 160 - rig.reboundVel * 9) * dt
        rig.rebound += rig.reboundVel * dt
      }
      const dipDepth = j.phase === 'bed' ? j.bedDip * MAX_DIP : rig.rebound
      rig.bed.scale.y = Math.abs(dipDepth) < 0.02 ? 0.02 : dipDepth

      // 時機區發光
      const zone = getTimingZone(j)
      if (zone !== 'none' && !j.disconnected) {
        const perfect = zone === 'perfect'
        const pulse = 0.75 + 0.25 * Math.sin(this.now * 28 + this.preTime * 28)
        rig.bedMat.color.setHex(perfect ? 0x22c55e : 0x4ade80)
        rig.bedMat.emissive.setHex(perfect ? 0x16a34a : 0x15803d)
        rig.bedMat.emissiveIntensity = perfect ? 0.9 : 0.5
        rig.zoneRing.visible = true
        rig.zoneMat.opacity = (perfect ? 0.85 : 0.5) * pulse
        rig.zoneRing.scale.setScalar(perfect ? 1 + 0.06 * pulse : 1)
      } else {
        rig.bedMat.color.setHex(0x1e293b)
        rig.bedMat.emissive.setHex(0x000000)
        rig.zoneRing.visible = false
      }
      rig.padMat.emissive.setHex(j.combo >= 2 ? 0x332200 : 0x000000)

      // 角色：腳底 = 床面 + jumper.y（床面階段跟著凹陷）；倒數期間站在床上待機
      if (!this.started) {
        ch.root.position.set(rig.x, BED_Y, 0)
        ch.root.scale.set(1, 1, 1)
        ch.setAnimation('idle', 1)
      } else if (j.phase === 'bed') {
        ch.root.position.set(rig.x, BED_Y - j.bedDip * MAX_DIP, 0)
        ch.root.scale.set(1 + j.bedDip * 0.22, 1 - j.bedDip * 0.2, 1 + j.bedDip * 0.22)
        ch.setAnimation('idle', 1)
      } else {
        // jump 動畫本身會把身體抬高約 0.55，扣回來讓腳底與判定高度一致
        ch.root.position.set(rig.x, BED_Y + j.y * HEIGHT_SCALE - 0.55, 0)
        const stretch = Math.min(0.18, Math.abs(j.vy) / 40)
        ch.root.scale.set(1 - stretch * 0.5, 1 + stretch, 1 - stretch * 0.5)
        ch.setAnimation('jump', j.vy > 0 ? 1.2 : 0.8)
      }
      ch.update(dt)

      // 高空收集物
      const items = this.logic.getCollectibles(p.id)
      for (const ir of rig.items) {
        const item = items[ir.slot]
        if (!item) continue
        const wy = BED_Y + CHEST + item.y * HEIGHT_SCALE
        if (item.active) {
          ir.group.visible = true
          ir.ghost.visible = false
          const scale = item.spawnFlash > 0 ? 1 + Math.sin((item.spawnFlash / 0.45) * Math.PI) * 0.35 : 1
          // 只在角色身體寬度內微微漂浮，確保視覺上仍在同一垂直軸
          ir.group.position.set(Math.sin(item.phase) * 0.22, wy + Math.sin(item.phase * 1.4) * 0.06, Math.cos(item.phase) * 0.18)
          ir.group.scale.setScalar(scale)
          ir.body.rotation.y = item.phase * 1.6
          ir.glow.scale.setScalar((item.kind === 'crown' ? 2.2 : 1.6) * (0.9 + 0.1 * Math.sin(item.phase * 3)))
        } else {
          ir.group.visible = false
          const spec = COLLECTIBLE_SLOTS[item.slot]
          const ratio = Math.max(0, Math.min(1, 1 - item.respawnTimer / spec.respawnSec))
          ir.ghost.visible = true
          ir.ghost.position.set(0, wy, 0)
          ir.ghost.scale.setScalar(Math.max(0.05, ratio))
        }
      }
    })

    // 相機隨最高者稍微抬升
    const targetLift = Math.max(0, Math.min(1.1, (maxY - 6.5) * 0.18))
    this.camLift += (targetLift - this.camLift) * Math.min(1, dt * 2.5)
  }

  private applyCamera() {
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.position.y += this.camLift
    this.engine.camera.lookAt(this.camLook.x, this.camLook.y + this.camLift, this.camLook.z)
    this.engine.camera.updateMatrixWorld()
  }

  private updatePlayCamera(dt: number) {
    const k = Math.min(1, dt * 5)
    this.camPos.lerp(this.scene3d.camPos, k)
    this.camLook.lerp(this.scene3d.camLook, k)
    this.applyCamera()
  }

  // ── HUD ──

  private toScreen(x: number, y: number, z: number) {
    this.projVec.set(x, y, z).project(this.engine.camera)
    return { x: (this.projVec.x + 1) * 0.5 * this.hud.width, y: (1 - this.projVec.y) * 0.5 * this.hud.height }
  }

  private outlined(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string) {
    g.save()
    g.font = `900 ${size}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.lineWidth = 6
    g.strokeStyle = 'rgba(15,23,42,0.85)'
    g.strokeText(text, x, y)
    g.fillStyle = color
    g.fillText(text, x, y)
    g.restore()
  }

  private currentRanks(): three.RankItem[] {
    const scores: Record<string, number> = {}
    const stats: Record<string, string> = {}
    for (const j of this.logic.jumpers) {
      scores[j.id] = j.score
      stats[j.id] = this.podiumStartAt !== null ? `${j.score}分 Lv${j.maxLevelReached}` : `${j.score}分·Lv${j.level}`
    }
    return three.rankByScores(this.ctx.players, scores, stats)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)
    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '彈跳床頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 左上：收集物分值圖例（避開右上主持人工具列）
    draw.roundRect(g, 24, 24, 610, 48, 24, 'rgba(15,23,60,0.62)', 'rgba(255,255,255,0.25)', 2)
    draw.text(g, '🥉銅星+10  🥈銀星+20  🥇金星+40  👑皇冠+70', 329, 49, 22, '#fff', 'center', 700)
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)

    const lw = Math.min(170, (width - 120) / Math.max(1, this.ctx.players.length) - 12)
    this.ctx.players.forEach((p) => {
      const j = this.logic.getJumper(p.id)
      const rig = this.scene3d.rigs.get(p.id)
      const ch = this.chars.get(p.id)
      if (!j || !rig || !ch) return

      // 床下：時機提示 + 6 格階數能量條
      const base = this.toScreen(rig.x, BED_Y - 0.15, BED_R + 0.2)
      const zone = getTimingZone(j)
      if (zone === 'perfect') this.outlined(g, '⚡ 完美按！', base.x, base.y - 6, 26, '#3ddc84')
      else if (zone === 'good') this.outlined(g, '按！', base.x, base.y - 6, 24, '#86efac')

      const meterY = base.y + 18
      const seg = (lw - 5 * 4) / MAX_LEVEL
      draw.roundRect(g, base.x - lw / 2 - 6, meterY - 4, lw + 12, 44, 12, 'rgba(15,23,42,0.72)', p.hex, 2)
      for (let lv = 1; lv <= MAX_LEVEL; lv++) {
        const sx = base.x - lw / 2 + (lv - 1) * (seg + 4)
        const active = lv <= j.level
        draw.roundRect(g, sx, meterY + 2, seg, 12, 5, active ? LEVEL_COLORS[lv] : 'rgba(255,255,255,0.18)')
      }
      draw.text(g, `Lv.${j.level} · ${j.score}分`, base.x, meterY + 28, 17, LEVEL_COLORS[j.level], 'center', 900)

      // 頭上：連擊 / 斷線
      const head = this.toScreen(ch.root.position.x, ch.root.position.y + 3.35, 0)
      if (j.disconnected) this.outlined(g, '📴 斷線', head.x, head.y, 22, '#cbd5e1')
      else if (j.combo >= 2) this.outlined(g, `🔥${j.combo}連`, head.x, head.y, 24, '#ffd84d')
    })

    // 浮動判定 / 得分文字
    for (const f of this.floats) {
      const pos = this.toScreen(this.laneX(f.playerId), BED_Y + CHEST + f.worldY * HEIGHT_SCALE, 0.6)
      g.save()
      g.globalAlpha = Math.max(0, 1 - f.age / f.life)
      this.outlined(g, f.text, pos.x, pos.y, f.size, f.color)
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
    this.ctx.audio.stopBgm()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '073-trampoline',
  thumbnail: '🤸',
  instructions: [
    '角色會在彈跳床上反覆彈跳，落到最低點外框發綠光時按「彈跳！」',
    '完美時機 +2 階、良好時機 +1 階（最高 6 階）；太早按或亂按會降回 1 階',
    '越高空的銅星、銀星、金星與皇冠分數越高，45 秒內總分最高者獲勝！',
  ],
  controller: { type: 'single-button', label: '彈跳！' },
  scoring: { unit: '分' },
  create: (ctx) => new TrampolineGame(ctx),
})
