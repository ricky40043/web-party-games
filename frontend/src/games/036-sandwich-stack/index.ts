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
  BEAT_MS,
  generateChart,
  SandwichLogic,
  type HitEvent,
  type Judge,
  type Kind,
  type Note,
} from './logic'
import {
  buildBakeryScene,
  createNoteVisual,
  type BakerySceneRefs,
  type StationRef,
} from './scene3d'

const JUDGE_TEXT: Record<Judge, string> = { perfect: '完美！', great: '很棒！', good: '還行', miss: '失誤' }
const JUDGE_COLOR: Record<Judge, string> = { perfect: '#ffd23f', great: '#3ddc84', good: '#4cc9f0', miss: '#ff4d4d' }
const JUDGE_HEX: Record<Judge, number> = { perfect: 0xffd23f, great: 0x3ddc84, good: 0x4cc9f0, miss: 0xff4d4d }
const SCALE = [294, 330, 370, 440, 494, 587, 659, 740] // D 大調五聲
const TRAVEL_MS = BEAT_MS * 2.6 // 食材在餐盤上方滑過抵達導引框的時間
const PODIUM_SEC = 3.0

interface Popup {
  playerId: string
  text: string
  color: string
  at: number
}

interface StackSnapshot {
  group: number
  layersLen: number
  broken: boolean
}

class SandwichStack implements MiniGame {
  private logic!: SandwichLogic
  private notes!: Note[]
  private engine!: three.PartyThreeEngine
  private bakery!: BakerySceneRefs
  private particles!: three.ParticleSystem
  private hud!: Canvas2D

  private now = 0
  private startMs = 0
  private pausedAt = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0

  private playedNote = 0
  private playedBeat = 0
  private popups: Popup[] = []
  private lastSent = new Map<string, number>()
  private animResetAt = new Map<string, number>()
  private stackSnapshots = new Map<string, StackSnapshot>()

  // 鏡頭與頒獎台狀態
  private podiumStartAt: number | null = null
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private smoothLiftY = 0
  private projVec = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.notes = generateChart(this.ctx.random, this.ctx.duration, this.ctx.music ? b=>this.ctx.music!.beatAt(b)*1000 : undefined)
    this.logic = new SandwichLogic(
      this.ctx.players.map((p) => p.id),
      this.notes,
    this.ctx.options?.wrongPenalty,
    )

    // 1. 陽光歐式烘焙坊 Three.js 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x60a5fa,
      skyBottom: 0xfef3c7,
      fogColor: 0xfef3c7,
      fogNear: 55,
      fogFar: 155,
      fov: 42,
    })

    // 2. 烘焙坊 3D 舞台（1～8 人動態橫排餐檯 + 紅磚烤箱 + 動物大廚 + 頒獎台）
    this.bakery = buildBakeryScene(this.ctx.players)
    this.engine.scene.add(this.bakery.root)

    // 3. 3D 粒子系統
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 5. 初始鏡頭設於高處斜角，準備賽前預覽運鏡
    const base = this.computeBaseCamera()
    this.camPos.set(base.pos.x - 4.5, base.pos.y + 4.2, base.pos.z + 5.5)
    this.camLook.set(0, 2.8, -1.5)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 賽前預覽（倒數階段）：角色呼吸 + 烤箱火焰 + 緩慢推鏡
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.bakery.updateEffects(dt, this.preTime)
      this.bakery.chars.forEach((ch) => ch.update(dt))
      this.updateIntroCamera(dt)
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.startMs = this.ctx.now()
    this.started = true
    this.ctx.sendToPlayers({ prompt: '左：放料　右：蓋吐司', locked: false, score: '0 分' })
  }

  private songMs() {
    if (!this.started) return 0
    return (this.pausedAt || this.ctx.now()) - this.startMs
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.podiumStartAt !== null || input.inputType !== 'beat') return
    if (this.logic.isOver(this.now, this.ctx.duration)) return
    const lane = Number(input.inputData?.lane)
    const ev = this.logic.hit(input.playerId, lane, this.ctx.inputTime(input) - this.startMs)
    if (ev) this.handle(ev)
  }

  private handle(ev: HitEvent) {
    const t = this.songMs()
    const p = this.logic.players.get(ev.playerId)!
    const st = this.bakery.stations.get(ev.playerId)
    const ch = this.bakery.chars.get(ev.playerId)

    if (ev.type === 'stray') {
      this.popups.push({
        playerId: ev.playerId,
        text: ev.lane === 1 ? '蓋錯時機！' : '太早／太晚 -50',
        color: '#ff9f9f',
        at: t,
      })
      if (ch) {
        ch.setAnimation('hit', 1.15)
        this.animResetAt.set(ev.playerId, this.now + 0.42)
      }
    } else {
      this.popups.push({
        playerId: ev.playerId,
        text: JUDGE_TEXT[ev.judge],
        color: JUDGE_COLOR[ev.judge],
        at: t,
      })
      if (ev.judge !== 'miss') {
        this.ctx.audio.beep(ev.judge === 'perfect' ? 1175 : ev.judge === 'great' ? 988 : 784, 0.05, 'sine', 0.04)
        if (st) {
          const stackTopY = st.plateTopY + this.getStackHeight(st)
          // 彈性擠壓三明治塔
          st.squashAmt = ev.judge === 'perfect' ? 0.28 : 0.2
          st.squashVel = 1.8
          // 完美 / 很棒星光環與美味火花
          if (ev.judge === 'perfect') {
            this.bakery.spawnStarRing(st, stackTopY + 0.08, 0xffd23f)
            this.particles.spawnSparks(st.x, stackTopY + 0.25, 0.6, 0xffd23f, 12)
          } else if (ev.judge === 'great') {
            this.bakery.spawnStarRing(st, stackTopY + 0.08, 0x3ddc84)
            this.particles.spawnSparks(st.x, stackTopY + 0.2, 0.6, 0x3ddc84, 7)
          } else {
            this.particles.spawnSparks(st.x, stackTopY + 0.2, 0.6, JUDGE_HEX[ev.judge], 5)
          }
        }
        if (ch) {
          if (ev.completed || ev.judge === 'perfect') {
            ch.setAnimation('jump', 1.25)
            this.animResetAt.set(ev.playerId, this.now + 0.5)
          } else {
            ch.setAnimation('swing', 1.35)
            this.animResetAt.set(ev.playerId, this.now + 0.42)
          }
        }
      } else {
        // 錯過單顆食材：食材歪斜滑落掉地 + 動物 hit
        if (st) {
          const dropY = st.targetRing.position.y
          this.bakery.spawnFallingPiece(ev.note.kind, st.x - 0.35, dropY, 0.6, this.ctx.random, false)
        }
        if (ch) {
          ch.setAnimation('hit', 1.1)
          this.animResetAt.set(ev.playerId, this.now + 0.42)
        }
      }

      if (ev.completed) {
        this.popups.push({ playerId: ev.playerId, text: '🥪 +500', color: '#ffd23f', at: t + 150 })
        this.ctx.audio.success()
        if (st) {
          const sw = p.sandwiches[ev.note.group]
          this.bakery.launchCompletedSandwich(st, sw ? sw.layers.slice() : [])
          this.particles.spawnConfetti(st.x, st.plateTopY + 1.2, 0.6, 26)
          // 完成後重置目前盤面快照，讓下一組立即準備底層吐司
          this.stackSnapshots.delete(ev.playerId)
        }
      }
    }

    if (ev.broke) {
      const group = ev.type === 'judge' ? ev.note.group : this.lastBroken(ev.playerId)
      const layers: Kind[] = group >= 0 ? [...p.sandwiches[group].layers, 'bread'] : ['bread']
      if (st) {
        let py = st.plateTopY + 0.15
        for (const k of layers) {
          this.bakery.spawnFallingPiece(k, st.x, py, 0.6, this.ctx.random, true)
          py += 0.14
        }
        this.particles.spawnDust(st.x, st.plateTopY + 0.2, 0.6, 6)
      }
      if (ch) {
        ch.setAnimation('hit', 1.25)
        this.animResetAt.set(ev.playerId, this.now + 0.55)
      }
      this.popups.push({ playerId: ev.playerId, text: '💥 散掉了！', color: '#ff4d4d', at: t + 150 })
      this.ctx.audio.fail()
    }

    const last = this.lastSent.get(ev.playerId) ?? -1e9
    if (t - last >= 300) {
      this.lastSent.set(ev.playerId, t)
      this.ctx.sendToPlayers({ score: `${p.score} 分 · 🥪×${p.completed}` }, [ev.playerId])
    }
  }

  private lastBroken(id: string) {
    const p = this.logic.players.get(id)!
    for (let g = p.sandwiches.length - 1; g >= 0; g--) if (p.sandwiches[g].broken) return g
    return -1
  }

  private getStackHeight(st: StationRef): number {
    // 依目前已疊層數粗算高度
    return 0.2 + Math.max(0, st.stackMeshes.length - 1) * 0.13
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    // 判斷是否結束並進入 3.0 秒 3D 頒獎台
    if (this.started && this.podiumStartAt === null && this.logic.isOver(now, this.ctx.duration)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.bakery.updateEffects(safeDt, now)
      this.bakery.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.bakery.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started && !this.pausedAt) {
      const t = this.songMs()
      this.playMusic(t)
      this.logic.sweep(t).forEach((ev) => this.handle(ev))
      this.popups = this.popups.filter((pp) => t - pp.at < 850)

      this.syncStations(t, safeDt)
      this.bakery.updateEffects(safeDt, now)
      this.bakery.chars.forEach((ch, id) => {
        const resetAt = this.animResetAt.get(id)
        if (resetAt !== undefined && now >= resetAt) {
          this.animResetAt.delete(id)
          ch.setAnimation('idle', 1)
        }
        ch.update(safeDt)
      })
      this.particles.update(safeDt)
      this.updatePlayCamera(safeDt)
    } else {
      // 尚未 start 或暫停中
      this.bakery.updateEffects(0, this.preTime)
      this.bakery.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  /** 同步每個玩家的餐盤三明治塔、發光對齊框與滑動中的 3D 食材音符 */
  private syncStations(t: number, dt: number) {
    const beatPhase = this.ctx.music ? this.ctx.music.phase(t/1000) : (t / BEAT_MS) % 1
    const pulse = 1 + 0.085 * Math.pow(Math.max(0, Math.cos(beatPhase * Math.PI)), 4)
    const slideSpan = Math.min(2.15, this.bakery.spacing * 0.47)

    let maxTowerLift = 0

    this.ctx.players.forEach((p) => {
      const st = this.bakery.stations.get(p.id)
      const ps = this.logic.players.get(p.id)
      if (!st || !ps) return

      // 1. 同步餐盤上的三明治堆疊
      const curGroup = this.logic.currentGroup(p.id, t)
      const sw = curGroup >= 0 ? ps.sandwiches[curGroup] : undefined
      const layers: Kind[] = sw && !sw.broken ? sw.layers : []
      const broken = Boolean(sw?.broken)
      const prev = this.stackSnapshots.get(p.id)
      if (!prev || prev.group !== curGroup || prev.layersLen !== layers.length || prev.broken !== broken) {
        this.bakery.rebuildStack(st, layers, broken)
        this.stackSnapshots.set(p.id, { group: curGroup, layersLen: layers.length, broken })
      }

      const stackH = this.getStackHeight(st)
      const towerLift = stackH * 0.6 + Math.min(1.4, ps.completed * 0.16)
      if (towerLift > maxTowerLift) maxTowerLift = towerLift

      // 2. 更新餐盤上方發光對齊導引框高度與顏色
      const desiredRingY = st.plateTopY + stackH + 1.15
      st.targetRing.position.y = THREE.MathUtils.lerp(st.targetRing.position.y, desiredRingY, Math.min(1, dt * 10))
      st.targetRing.scale.setScalar(pulse)
      st.guideBeam.position.y = (st.plateTopY + st.targetRing.position.y) * 0.5

      // 找出下一個即將抵達對齊框的音符（用來切換導引框顏色：紅=放料、藍=蓋吐司）
      let nextLane: 0 | 1 | null = null
      const activeIds = new Set<number>()

      for (let k = 0; k < this.notes.length; k++) {
        const note = this.notes[k]
        const ahead = note.t - t
        if (ahead > TRAVEL_MS) break
        if (ps.judged[k]) continue
        if (ahead < -260) continue

        if (nextLane === null && ahead >= -160 && ahead <= BEAT_MS * 1.3) {
          nextLane = note.lane
        }

        activeIds.add(note.id)
        let mesh = st.noteMeshes.get(note.id)
        if (!mesh) {
          mesh = createNoteVisual(note.kind, note.lane)
          this.bakery.root.add(mesh)
          st.noteMeshes.set(note.id, mesh)
        }

        // 沿餐盤上方局部滑軌由右往左滑過發光導引框（不與鄰居重疊）
        const ratio = ahead / TRAVEL_MS
        const nx = st.x + ratio * slideSpan
        const ny = st.targetRing.position.y + Math.abs(ratio) * 0.34
        const nz = 0.6 + (note.lane === 1 ? 0.08 : 0)
        mesh.position.set(nx, ny, nz)

        // 接近對齊框時微微放大，邊緣淡入縮放
        const nearBoost = Math.abs(ahead) < 160 ? 1 + (1 - Math.abs(ahead) / 160) * 0.22 : 1
        const edgeFade = ratio > 0.8 ? Math.max(0.15, (1 - ratio) / 0.2) : ratio < -0.05 ? Math.max(0.2, 1 + ratio * 3) : 1
        mesh.scale.setScalar(nearBoost * edgeFade)
        mesh.rotation.y = ratio * 0.8
      }

      // 清理已判定或滑出的音符 3D 物件
      st.noteMeshes.forEach((mesh, noteId) => {
        if (!activeIds.has(noteId)) {
          this.bakery.root.remove(mesh)
          st.noteMeshes.delete(noteId)
        }
      })

      // 導引框與光柱顏色同步
      const ringColor = nextLane === 0 ? 0xff4d6d : nextLane === 1 ? 0x3a86ff : 0xffd23f
      st.targetRingMat.color.setHex(ringColor)
      st.targetRingMat.emissive.setHex(ringColor)
      st.targetRingMat.emissiveIntensity = nextLane !== null ? 0.85 : 0.45
      st.guideBeamMat.color.setHex(ringColor)
      st.guideBeamMat.opacity = nextLane !== null ? 0.22 : 0.1
    })

    // 平滑更新鏡頭抬升目標
    this.smoothLiftY = THREE.MathUtils.lerp(this.smoothLiftY, maxTowerLift, Math.min(1, dt * 3.5))
  }

  private clearAllNoteMeshes() {
    this.bakery.stations.forEach((st) => {
      st.noteMeshes.forEach((mesh) => this.bakery.root.remove(mesh))
      st.noteMeshes.clear()
    })
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.clearAllNoteMeshes()
    this.ctx.music?.stop()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 時間到！頒獎典禮！', locked: true })

    const ranks = this.computeRanks()
    this.bakery.podium.placeCharacters(ranks, this.bakery.chars, this.particles)
  }

  private computeRanks(): three.RankItem[] {
    const scores = this.logic.scores()
    const stats: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const st = this.logic.players.get(p.id)
      stats[p.id] = st ? `${st.score}分 🥪${st.completed}` : '0分'
    })
    return three.rankByScores(this.ctx.players, scores, stats)
  }

  /** 依人數計算最佳基礎鏡頭位置（確保 1～8 人滿版居中、絕無大片空白） */
  private computeBaseCamera() {
    const n = this.ctx.players.length
    const span = this.bakery.totalSpan
    const dist = n <= 1 ? 8.8 : n <= 2 ? 10.6 : Math.max(11.5, span * 0.78 + 6.2)
    const y = n <= 2 ? 4.8 : Math.min(8.2, 4.8 + (n - 2) * 0.45)
    return {
      pos: new THREE.Vector3(0, y, dist),
      look: new THREE.Vector3(0, 2.15, -0.35),
    }
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    const base = this.computeBaseCamera()
    const startPos = new THREE.Vector3(base.pos.x - 4.5, base.pos.y + 4.2, base.pos.z + 5.5)
    const startLook = new THREE.Vector3(0, 2.8, -1.5)

    this.camPos.lerpVectors(startPos, base.pos, ease)
    this.camLook.lerpVectors(startLook, base.look, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.2))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number) {
    const base = this.computeBaseCamera()
    const lift = this.smoothLiftY
    const desiredPos = new THREE.Vector3(base.pos.x, base.pos.y + lift * 0.65, base.pos.z + lift * 0.3)
    const desiredLook = new THREE.Vector3(base.look.x, base.look.y + lift * 0.55, base.look.z)
    const k = Math.min(1, dt * 5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private playMusic(t: number) {
    if(this.ctx.music)return
    const durMs = this.ctx.duration * 1000
    while (this.playedBeat * BEAT_MS <= t && this.playedBeat * BEAT_MS < durMs) {
      const b = this.playedBeat++
      if (b % 2 === 0) this.ctx.audio.beep(85, 0.14, 'sine', 0.16)
      else this.ctx.audio.beep(160, 0.06, 'triangle', 0.06)
      this.ctx.audio.beep(2200, 0.02, 'square', 0.02)
    }
    while (this.playedNote < this.notes.length && this.notes[this.playedNote].t <= t) {
      const n = this.notes[this.playedNote++]
      if (n.kind === 'bread') this.ctx.audio.beep(147, 0.25, 'sawtooth', 0.05)
      else this.ctx.audio.beep(SCALE[n.pitch], 0.14, 'triangle', 0.07)
    }
  }

  /** 將 3D 世界座標投影到 1920x1080 HUD 座標 */
  private projectToHud(x: number, y: number, z: number): { x: number; y: number } {
    this.projVec.set(x, y, z)
    this.projVec.project(this.engine.camera)
    return {
      x: (this.projVec.x * 0.5 + 0.5) * this.hud.width,
      y: (-this.projVec.y * 0.5 + 0.5) * this.hud.height,
    }
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.computeRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '三明治疊疊頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 1. 頂部倒數條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 2. 右上軌道操作提示膠囊（y = 92，嚴格 >= 86 避免與主持人工具列重疊）
    draw.roundRect(g, width - 468, 92, 432, 54, 27, 'rgba(15, 23, 42, 0.78)', 'rgba(255, 210, 63, 0.75)', 3)
    draw.text(g, '🔴 左鍵放料　🔵 右鍵蓋吐司', width - 252, 120, 25, '#fef3c7')

    // 3. 每個玩家餐盤上方的浮動判定文字（完美！/ 很棒！/ 🥪 +500 / 💥 散掉了！）
    const t = this.songMs()
    for (const pp of this.popups) {
      if (t < pp.at) continue
      const st = this.bakery.stations.get(pp.playerId)
      if (!st) continue
      const k = (t - pp.at) / 850
      if (k >= 1) continue
      const pos = this.projectToHud(st.x, st.targetRing.position.y + 0.95, 0.6)
      g.save()
      g.globalAlpha = Math.max(0, 1 - k * k)
      const py = pos.y - k * 54
      draw.text(g, pp.text, pos.x, py, 34, pp.color)
      g.restore()
    }

    // 4. 賽前提示橫幅
    if (!this.started) {
      draw.roundRect(g, 610, height - 210, 700, 82, 41, 'rgba(15, 23, 42, 0.82)', '#ffd23f', 4)
      draw.text(g, '🥪 跟著節拍疊出美味三明治！', 960, height - 168, 38, '#fef3c7')
    }

    // 5. 底部即時排名條（2～8 人緊湊防重疊）
    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
  }

  pause() {
    if (this.started && !this.pausedAt) this.pausedAt = this.ctx.now()
  }

  resume() {
    if (!this.pausedAt) return
    this.startMs += this.ctx.now() - this.pausedAt
    this.pausedAt = 0
  }

  onPlayerDisconnected() {
    // 單次點擊節奏遊戲沒有連續狀態；斷線的人之後的食材都會失誤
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
  gameId: '036-sandwich-stack',
  thumbnail: '🥪',
  instructions: [
    '食材會跟著節拍在餐盤上方滑向發光對齊框',
    '紅色（左鍵）：食材抵達對齊框時按下放料',
    '藍色（右鍵）：每 4 個料後的吐司到了才按，蓋錯時機整份散掉',
    '判定分＋每完成一份三明治 +500，總分最高登上 3D 頒獎台獲勝！',
  ],
  controller: { type: 'rhythm', lanes: 2 },
  scoring: { unit: '分' },
  create: (ctx) => new SandwichStack(ctx),
})
