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
import { BEAT_MS, BPM, generateChart, HotdogLogic, type HitEvent, type Judge, type Note, type Topping } from './logic'
import { chooseHotdogTrack, type HotdogTrack } from './music'
import { drawRhythmRail } from '@/sdk/rhythm-stage'
import type { PhoneRhythmNote } from '@/sdk/phone-visual'
import {
  BUN_BASE_Y,
  BUN_Z,
  buildHotdogScene,
  CHAR_OFFSET_X,
  CHAR_Z,
  createSyncHalo,
  createToppingMesh,
  JUDGE_Y,
  TOP_Y,
  type HotdogSceneRefs,
} from './scene3d'

const JUDGE_TEXT: Record<Judge, string> = { perfect: '完美！', great: '很棒！', good: '還行', miss: '失誤' }
const JUDGE_COLOR: Record<Judge, string> = { perfect: '#ffd23f', great: '#3ddc84', good: '#4cc9f0', miss: '#ff4d4d' }
const JUDGE_HEX: Record<Judge, number> = { perfect: 0xffd23f, great: 0x3ddc84, good: 0x4cc9f0, miss: 0xff4d4d }
// C 大調五聲音階（旋律）
const SCALE = [262, 294, 330, 392, 440, 523, 587, 659]
const FALL_MS = BEAT_MS * 2 // 配料從上方落到麵包要兩拍
const PODIUM_SEC = 5.5
const MAX_STACK_H = 3.1
const MAX_GROUND_ITEMS = 10

interface Popup {
  playerId: string
  text: string
  color: string
  at: number // songMs
}

interface DropAnim {
  playerId: string
  mesh: THREE.Object3D
  vx: number
  vy: number
  vz: number
  rx: number
  rz: number
  life: number
  maxLife: number
  landed: boolean
}

class HotdogCatch implements MiniGame {
  private logic!: HotdogLogic
  private track!: HotdogTrack
  private notes!: Note[]
  private phoneNotes: PhoneRhythmNote[] = []
  private engine!: three.PartyThreeEngine
  private scene3d!: HotdogSceneRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private charActionUntil = new Map<string, number>()
  private hud!: Canvas2D

  // 動態 3D 配料物件追蹤（key: `${playerId}:${noteId}`）
  private fallingMeshes = new Map<string, THREE.Object3D>()
  private toppingTemplates = new Map<string, THREE.Group>()
  private syncHalo?: THREE.Mesh
  private drops: DropAnim[] = []
  private popups: Popup[] = []

  // 時間與狀態
  private now = 0
  private startMs = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null
  private lastSent = new Map<string, number>()
  private feedbackSeq = 0

  // 鏡頭平滑插值
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private projVec = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.track = chooseHotdogTrack(this.ctx.roundId, this.ctx.options?.musicTrack)
    this.notes = generateChart(
      this.ctx.random,
      this.ctx.duration,
      this.ctx.music ? b => this.ctx.music!.beatAt(b) * 1000 : undefined,
      this.track.patterns,
      this.ctx.music?.track.file ? this.ctx.music.beats : undefined,
    )
    this.phoneNotes = this.notes.map(n => ({
      t: n.t,
      lane: 0,
      label: n.sync ? '⚡' : '♪',
      color: n.sync ? '#e879f9' : this.track.color,
    }))
    this.logic = new HotdogLogic(
      this.ctx.players.map((p) => p.id),
      this.notes,
    this.ctx.options?.wrongPenalty,
    )

    // 1. 建立陽光藍天 3D 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x0284c7,
      skyBottom: 0xbae6fd,
      fogColor: 0xdbeafe,
      fogNear: 55,
      fogFar: 165,
      fov: 45,
    })

    // 2. 建立陽光野餐美式餐車熱狗攤舞台
    this.scene3d = buildHotdogScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.scene3d.root)
    const templates = new THREE.Group()
    templates.visible = false
    for (const kind of new Set(this.notes.map(note => note.kind))) {
      for (const half of [false, true]) {
        const topping = createToppingMesh(kind, half)
        this.toppingTemplates.set(`${kind}:${half}`, topping)
        templates.add(topping)
      }
    }
    this.syncHalo = createSyncHalo()
    templates.add(this.syncHalo)
    this.engine.scene.add(templates)

    // 3. 3D 粒子系統（金星火花、草地煙塵、頒獎彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 建立 1～8 隻 Low Poly 動物選手
    this.ctx.players.forEach((p, i) => {
      const station = this.scene3d.stations.get(p.id)!
      const ch = new three.PartyCharacter(p, i)
      ch.root.position.set(station.x + CHAR_OFFSET_X, 0, CHAR_Z)
      ch.setFacing(0.22) // 略站熱狗盤左後方並微面向熱狗盤露臉
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
      // 長名字的名牌比 7、8 人的站距還寬，縮到不互蓋
      const labelW = ch.labelBox()?.w
      if (labelW) ch.zoomLabel(Math.min(1, (this.scene3d.spacing * 0.97) / labelW))
    })

    // 5. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始預覽運鏡起點（高角度斜看野餐公園與熱狗餐車）
    const { pos: readyPos, look: readyLook } = this.getPlayCameraPose()
    this.camPos.set(readyPos.x - 5.5, readyPos.y + 4.2, readyPos.z + 4.5)
    this.camLook.copy(readyLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 賽前預覽循環（倒數期間讓動物呼吸、白雲飄動、鏡頭緩慢拉近）
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.scene3d.updateAmbient(dt, this.preTime, (this.preTime * (BPM / 60)) % 1)
      this.updateIntroCamera(dt)
      this.chars.forEach((ch) => ch.update(dt))
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    if (!this.ctx.music) this.ctx.audio.setRhythmTrack?.(this.buildRhythmTrack())
    this.startMs = this.ctx.now() - this.ctx.gameTime() * 1000
    this.started = true
    const activeTitle = this.ctx.music?.track.file ? this.ctx.music.track.id : this.track.title
    this.ctx.sendToPlayers({ prompt: `🌭 ${activeTitle}・到線按「接住」（⚡ 為快接）`, locked: false, score: '0 分', phoneVisual: {
      kind: 'rhythm', title: `${activeTitle} · 熱狗拍譜`, originMs: this.startMs, lanes: 1,
      laneLabels: [{ label: '接住', color: this.track.color }], notes: this.phoneNotes,
    } })
  }

  private songMs() {
    if (!this.started) return 0
    return this.ctx.gameTime() * 1000
  }

  private getPlayCameraPose(): { pos: THREE.Vector3; look: THREE.Vector3 } {
    const span = this.scene3d.span
    const camZ = Math.max(12.2, 9.8 + span * 0.84)
    const camY = Math.max(5.0, 4.4 + span * 0.17)
    return {
      pos: new THREE.Vector3(0, camY, camZ),
      look: new THREE.Vector3(0, 3.15, -0.45),
    }
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    const { pos: readyPos, look: readyLook } = this.getPlayCameraPose()
    const startPos = new THREE.Vector3(-5.5, readyPos.y + 4.2, readyPos.z + 4.5)
    const startLook = new THREE.Vector3(0, 3.6, -2.5)

    this.camPos.lerpVectors(startPos, readyPos, ease)
    this.camLook.lerpVectors(startLook, readyLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.2))
    this.engine.camera.lookAt(this.camLook)
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.podiumStartAt !== null || input.inputType !== 'beat') return
    if (this.logic.isOver(this.now, this.ctx.duration)) return
    const ev = this.logic.hit(input.playerId, this.ctx.inputTime(input) - this.startMs)
    if (!ev) return
    this.handle(ev)
    const grade = ev.type === 'stray' ? 'miss' : ev.judge
    const p = this.logic.players.get(ev.playerId)!
    this.ctx.sendToPlayers({ score: `${p.score} 分 · ${p.combo} 連擊`, feedback: {
      text: ev.type === 'stray' ? '太早／太晚' : JUDGE_TEXT[grade], color: JUDGE_COLOR[grade],
      kind: grade, lane: 0, seq: ++this.feedbackSeq,
    } }, [ev.playerId])
  }

  private handle(ev: HitEvent) {
    const t = this.songMs()
    const p = this.logic.players.get(ev.playerId)!
    const station = this.scene3d.stations.get(ev.playerId)
    const ch = this.chars.get(ev.playerId)

    if (ev.type === 'stray') {
      this.ctx.audio.beep(165, 0.06, 'triangle', 0.05)
      this.pushPopup({ playerId: ev.playerId, text: this.logic.wrongPenalty ? `太早／太晚 -${this.logic.wrongPenalty}` : '斷連擊', color: '#ff9f9f', at: t })
      if (station) {
        station.flashColor.setHex(0xff4d4d)
        station.flashTimer = 0.28
      }
      if (ch) {
        ch.setAnimation('hit', 1.3)
        this.charActionUntil.set(ev.playerId, this.now + 0.32)
      }
      if (station) {
        this.particles.spawnDust(station.x, 0.2, BUN_Z, 2)
      }
    } else {
      this.pushPopup({ playerId: ev.playerId, text: JUDGE_TEXT[ev.judge], color: JUDGE_COLOR[ev.judge], at: t })
      // 移除該音符正在落下的 3D 物件
      this.removeFallingMesh(ev.playerId, ev.note.id)

      if (ev.judge === 'miss') {
        if (station) {
          station.flashColor.setHex(0xff4d4d)
          station.flashTimer = 0.3
          this.spawnDrop(ev.playerId, ev.note.kind, false)
          this.particles.spawnDust(station.x, 0.2, BUN_Z, 2)
        }
        if (ch) {
          ch.setAnimation('hit', 1.2)
          this.charActionUntil.set(ev.playerId, this.now + 0.35)
        }
        this.ctx.sendToPlayers(
          {
            score: `${p.score} 分 · ${p.combo} 連擊`,
            feedback: {
              text: 'MISS',
              color: JUDGE_COLOR.miss,
              kind: 'miss',
              lane: 0,
              seq: ++this.feedbackSeq,
            },
          },
          [ev.playerId],
        )
      } else {
        // 接住成功！
        if (station) {
          station.flashColor.setHex(JUDGE_HEX[ev.judge])
          station.flashTimer = 0.26
          station.bounceTimer = 0.22
          this.addStackMesh(ev.playerId, ev.note.kind, ev.judge === 'good')
          if (ev.judge === 'good') {
            this.spawnDrop(ev.playerId, ev.note.kind, true)
          }
          // 金星與美味火花粒子
          const sparkY = BUN_BASE_Y + 0.45 + Math.min(MAX_STACK_H, station.stackCount * 0.14)
          this.particles.spawnSparks(station.x, sparkY, BUN_Z, JUDGE_HEX[ev.judge], ev.judge === 'perfect' ? 10 : 6)
          if (p.combo > 0 && p.combo % 5 === 0) {
            this.particles.spawnConfetti(station.x, sparkY + 0.4, BUN_Z, 16)
          }
        }
        if (ch) {
          ch.setAnimation(ev.judge === 'perfect' ? 'jump' : 'swing', 1.35)
          this.charActionUntil.set(ev.playerId, this.now + 0.3)
        }
        this.ctx.audio.beep(ev.judge === 'perfect' ? 1047 : ev.judge === 'great' ? 880 : 660, 0.05, 'sine', 0.04)
      }
    }

    const last = this.lastSent.get(ev.playerId) ?? -1e9
    if (t - last >= 300) {
      this.lastSent.set(ev.playerId, t)
      this.ctx.sendToPlayers({ score: `${p.score} 分 · ${p.combo} 連擊` }, [ev.playerId])
    }
  }

  private pushPopup(next: Popup) {
    this.popups = this.popups.filter((p) => p.playerId !== next.playerId)
    this.popups.push(next)
  }

  private topping(kind: Topping, half = false) {
    return this.toppingTemplates.get(`${kind}:${half}`)!.clone(true)
  }

  private addStackMesh(playerId: string, kind: Topping, half: boolean) {
    const station = this.scene3d.stations.get(playerId)
    if (!station) return
    const mesh = this.topping(kind, half)
    mesh.rotation.y = (this.ctx.random() - 0.5) * 0.25
    station.stackGroup.add(mesh)
    station.stackCount = station.stackGroup.children.length
  }

  private spawnDrop(playerId: string, kind: Topping, half: boolean) {
    const station = this.scene3d.stations.get(playerId)
    if (!station) return
    const mesh = this.topping(kind, half)
    mesh.position.set(station.x, JUDGE_Y, BUN_Z)
    this.scene3d.dropLayer.add(mesh)
    const dir = (this.ctx.random() < 0.5 ? -1 : 1) * (0.65 + this.ctx.random() * 0.75)
    this.drops.push({
      playerId,
      mesh,
      vx: half ? Math.abs(dir) * 1.1 : dir,
      vy: 1.8 + this.ctx.random() * 1.1,
      vz: 0.7 + this.ctx.random() * 0.9,
      rx: (this.ctx.random() - 0.5) * 9,
      rz: (this.ctx.random() - 0.5) * 9,
      life: 0,
      maxLife: 1.1,
      landed: false,
    })
  }

  private removeFallingMesh(playerId: string, noteId: number) {
    const key = `${playerId}:${noteId}`
    const mesh = this.fallingMeshes.get(key)
    if (mesh) {
      this.scene3d.fallingLayer.remove(mesh)
      this.fallingMeshes.delete(key)
    }
  }

  private clearAllFallingMeshes() {
    this.fallingMeshes.forEach((mesh) => this.scene3d.fallingLayer.remove(mesh))
    this.fallingMeshes.clear()
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    // 判斷是否進入 3.0 秒 3D 頒獎台階段
    if (this.started && this.podiumStartAt === null && this.logic.isOver(now, this.ctx.duration)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.updateAmbient(safeDt, now, (now * (BPM / 60)) % 1)
      this.scene3d.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      const t = this.songMs()
      this.logic.sweep(t).forEach((ev) => this.handle(ev))
      this.popups = this.popups.filter((p) => t - p.at < 700)

      const beatPhase = this.ctx.music ? this.ctx.music.phase(t/1000) : (t / BEAT_MS) % 1
      this.scene3d.updateAmbient(safeDt, now, beatPhase)
      this.syncFallingNotes(t)
      this.updateStations(safeDt, now, beatPhase)
      this.updateDrops(safeDt)
      this.updateCharacters(safeDt, now)
      this.particles.update(safeDt)

      // 平滑追蹤比賽鏡頭
      const { pos, look } = this.getPlayCameraPose()
      this.camPos.lerp(pos, Math.min(1, safeDt * 6))
      this.camLook.lerp(look, Math.min(1, safeDt * 6))
      this.engine.camera.position.copy(this.camPos)
      this.engine.camera.lookAt(this.camLook)
    } else {
      // 尚未開始或暫停中
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private enterPodium(now: number) {
    this.ctx.audio.setRhythmTrack?.([])
    this.podiumStartAt = now
    this.clearAllFallingMeshes()
    this.ctx.music?.stop()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 時間到！頒獎典禮！', locked: true })

    const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
    this.chars.forEach((ch) => ch.zoomLabel(1))
    this.scene3d.podium.placeCharacters(ranks, this.chars, this.particles)
  }

  private syncFallingNotes(t: number) {
    const activeKeys = new Set<string>()
    for (const p of this.ctx.players) {
      const st = this.logic.players.get(p.id)!
      const station = this.scene3d.stations.get(p.id)!
      for (let k = 0; k < this.notes.length; k++) {
        const note = this.notes[k]
        const ahead = note.t - t
        if (ahead > FALL_MS) break
        if (st.judged[k]) continue
        const y = JUDGE_Y + (ahead / FALL_MS) * (TOP_Y - JUDGE_Y)
        if (y < 0.25) continue

        const key = `${p.id}:${note.id}`
        activeKeys.add(key)
        let mesh = this.fallingMeshes.get(key)
        if (!mesh) {
          const wrap = new THREE.Group()
          const item = this.topping(note.kind)
          item.scale.setScalar(1.12)
          wrap.add(item)
          if (note.sync) {
            wrap.add(this.syncHalo!.clone())
          }
          this.scene3d.fallingLayer.add(wrap)
          this.fallingMeshes.set(key, wrap)
          mesh = wrap
        }
        mesh.position.set(station.x, y, BUN_Z)
        mesh.rotation.y = this.now * 1.8 + k * 0.7
      }
    }

    // 清理已經離開畫面的未判定音符網格
    for (const [key, mesh] of this.fallingMeshes.entries()) {
      if (!activeKeys.has(key)) {
        this.scene3d.fallingLayer.remove(mesh)
        this.fallingMeshes.delete(key)
      }
    }
  }

  private updateStations(dt: number, now: number, beatPhase: number) {
    const beatPulse = Math.pow(Math.max(0, 1 - beatPhase), 2.5)
    for (const p of this.ctx.players) {
      const station = this.scene3d.stations.get(p.id)
      if (!station) continue

      // 判定圈隨節拍呼吸，命中／失誤時閃爍對應顏色
      if (station.flashTimer > 0) {
        station.flashTimer = Math.max(0, station.flashTimer - dt)
        station.ringMat.emissive.copy(station.flashColor)
        station.ringMat.emissiveIntensity = 1.6
        const pop = 1 + (station.flashTimer / 0.28) * 0.22
        station.ringMesh.scale.set(pop, pop, 1)
      } else {
        station.ringMat.emissive.copy(station.baseColor)
        station.ringMat.emissiveIntensity = 0.55 + beatPulse * 0.65
        const s = 1 + beatPulse * 0.08
        station.ringMesh.scale.set(s, s, 1)
      }

      // 麵包托盤接住時的彈跳壓縮動畫
      let bunOffsetY = 0
      let bunScaleY = 1
      if (station.bounceTimer > 0) {
        station.bounceTimer = Math.max(0, station.bounceTimer - dt)
        const u = 1 - station.bounceTimer / 0.22
        const arc = Math.sin(u * Math.PI)
        bunOffsetY = arc * 0.22
        bunScaleY = 1 - arc * 0.14
      }
      station.bunGroup.position.y = BUN_BASE_Y + bunOffsetY
      station.bunGroup.scale.set(1 + (1 - bunScaleY) * 0.5, bunScaleY, 1 + (1 - bunScaleY) * 0.5)

      // 熱狗堆疊高度壓縮與左右微搖晃（越疊越高越晃）
      const children = station.stackGroup.children
      const count = children.length
      if (count > 0) {
        const step = Math.min(0.17, MAX_STACK_H / count)
        const swayAmp = Math.min(0.28, count * 0.008)
        for (let i = 0; i < count; i++) {
          const item = children[i]
          const ratio = i / Math.max(1, count)
          item.position.y = i * step
          item.position.x = Math.sin(now * 3.2 + i * 0.18) * swayAmp * ratio
        }
      }
    }
  }

  private updateDrops(dt: number) {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]
      d.life += dt
      if (!d.landed) {
        d.vy -= 13.5 * dt
        d.mesh.position.x += d.vx * dt
        d.mesh.position.y += d.vy * dt
        d.mesh.position.z += d.vz * dt
        d.mesh.rotation.x += d.rx * dt
        d.mesh.rotation.z += d.rz * dt
        if (d.mesh.position.y <= 0.12) {
          d.mesh.position.y = 0.12
          d.landed = true
          // 移交到地上配料清單（保留最近 MAX_GROUND_ITEMS 個）
          const station = this.scene3d.stations.get(d.playerId)
          this.scene3d.dropLayer.remove(d.mesh)
          if (station) {
            this.scene3d.groundLayer.add(d.mesh)
            station.groundItems.push(d.mesh)
            while (station.groundItems.length > MAX_GROUND_ITEMS) {
              const old = station.groundItems.shift()!
              this.scene3d.groundLayer.remove(old)
            }
          }
          this.drops.splice(i, 1)
        }
      } else if (d.life >= d.maxLife) {
        this.scene3d.dropLayer.remove(d.mesh)
        this.drops.splice(i, 1)
      }
    }
  }

  private updateCharacters(dt: number, now: number) {
    this.ctx.players.forEach((p) => {
      const ch = this.chars.get(p.id)
      if (!ch) return
      const until = this.charActionUntil.get(p.id) ?? 0
      if (now >= until && ch.currentAnim !== 'idle') {
        ch.setAnimation('idle', 1)
      }
      ch.update(dt)
    })
  }

  /** 合成伴奏：每拍鼓聲＋音符出現時的旋律（保留原節拍音軌） */
  private buildRhythmTrack() {
    const beat = Array.from({ length: Math.ceil(this.ctx.duration * 1000 / BEAT_MS) }, (_, i) => ({
      t: i * BEAT_MS,
      freq: i % 2 ? 1800 : 90,
      dur: i % 2 ? 0.03 : 0.14,
      type: i % 2 ? 'square' as const : 'sine' as const,
      vol: i % 2 ? 0.025 : 0.16,
    }))
    return [...beat, ...this.notes.map(n => ({ t: n.t, freq: SCALE[n.pitch], dur: 0.16, type: 'triangle' as const, vol: 0.09 }))]
  }

  private projectToHud(wx: number, wy: number, wz: number, width: number, height: number) {
    this.engine.camera.updateMatrixWorld()
    this.projVec.set(wx, wy, wz).project(this.engine.camera)
    return {
      x: (this.projVec.x * 0.5 + 0.5) * width,
      y: (-this.projVec.y * 0.5 + 0.5) * height,
    }
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '熱狗接接樂頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 1. 頂部倒數計時條
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

    // 2. 左上角補充提示膠囊（y >= 86 避開主持人工具列，顯示當前曲名與即時 BPM）
    const musicTitle = this.ctx.music?.track.id || this.track.title
    const frac = Math.max(0, Math.min(1, this.now / Math.max(1, this.ctx.duration)))
    const liveBpm = this.ctx.music && this.ctx.music.track.file
      ? Math.round(this.ctx.music.bpm)
      : Math.round(this.track.startBpm + (this.track.endBpm - this.track.startBpm) * frac)
    draw.roundRect(g, 36, 92, 410, 52, 26, 'rgba(15, 23, 42, 0.78)', this.track.color, 3)
    draw.text(g, `🌭 ${musicTitle} · ${liveBpm} BPM`, 241, 119, 22, '#fde047')

    const t = this.songMs()

    // 3. 連擊徽章（置於麵包盤正下方低位）與判定浮字（每人 1 筆、限寬、奇偶錯高防互蓋）
    if (this.started) {
      drawRhythmRail(g, this.phoneNotes, t, '配料落線 · 接住', 156)
      const n = this.ctx.players.length
      const lanePx =
        n >= 2
          ? Math.max(
              96,
              Math.abs(
                this.projectToHud(this.scene3d.stations.get(this.ctx.players[1].id)!.x, 4.1, BUN_Z, width, height).x -
                  this.projectToHud(this.scene3d.stations.get(this.ctx.players[0].id)!.x, 4.1, BUN_Z, width, height).x,
              ),
            )
          : 260
      this.ctx.players.forEach((p) => {
        const st = this.logic.players.get(p.id)!
        const station = this.scene3d.stations.get(p.id)
        if (!station) return
        if (st.combo >= 5) {
          const pos = this.projectToHud(station.x, 0.45, BUN_Z + 0.35, width, height)
          draw.roundRect(g, pos.x - 52, pos.y - 18, 104, 34, 17, 'rgba(236, 72, 153, 0.9)', '#ffffff', 2.5)
          draw.text(g, `${st.combo} 連擊`, pos.x, pos.y - 1, 19, '#ffffff')
        }
      })

      const maxPopupW = Math.floor(lanePx * 0.86)
      const measure = (txt: string, px: number) => {
        g.font = `900 ${px}px "PingFang TC", "Noto Sans TC", system-ui, sans-serif`
        const w = g.measureText?.(txt)?.width
        return typeof w === 'number' && Number.isFinite(w) && w > 0 ? w : draw.measureApprox(txt, px)
      }
      for (const pp of this.popups) {
        const station = this.scene3d.stations.get(pp.playerId)
        if (!station) continue
        const idx = this.ctx.players.findIndex((p) => p.id === pp.playerId)
        const k = Math.min(1, Math.max(0, (t - pp.at) / 700))
        const pos = this.projectToHud(station.x, 4.2 + (idx % 2) * 0.55 + k * 0.7, BUN_Z, width, height)
        const fitted = draw.fitLabel(measure, pp.text, maxPopupW, n >= 6 ? 24 : 32, 16)
        g.save()
        g.globalAlpha = 1 - k
        g.lineWidth = 6
        g.strokeStyle = 'rgba(15, 23, 42, 0.88)'
        g.font = `900 ${fitted.size}px "PingFang TC", "Noto Sans TC", system-ui, sans-serif`
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.strokeText(fitted.text, pos.x, pos.y)
        g.fillStyle = pp.color
        g.fillText(fitted.text, pos.x, pos.y)
        g.restore()
      }
    } else {
      // 賽前預覽提示膠囊
      draw.roundRect(g, 560, 140, 800, 74, 37, 'rgba(15, 23, 42, 0.78)', '#ffd23f', 4)
      draw.text(g, '🌭 看準節拍，配料落到發光圈時按下！', 960, 178, 34, '#fde047')
    }

    // 4. 底部即時排名條（2～8 人緊湊防重疊）
    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
  }

  pause() {}

  resume() {}

  onPlayerDisconnected() {
    // 單次點擊遊戲沒有連續狀態；斷線的人之後的配料都會掉到地上
  }

  getResult() {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {
    this.destroyed = true
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '035-hotdog-catch',
  thumbnail: '🌭',
  instructions: ({ wrongPenalty }) => [
    '看配料從上方落下。',
    '落到熱狗麵包的發光圈時，按「接住」。',
    wrongPenalty == null ? '空按會斷連擊。' : wrongPenalty === 0 ? '空按會斷連擊，不扣分。' : `空按會斷連擊，扣 ${wrongPenalty} 分。`,
    '連續接住加分更多，總分最高的人贏！',
  ],
  controller: { type: 'rhythm', lanes: 1, buttons: [{ id: '0', label: '接住 🌭', color: '#f08a43' }] },
  scoring: { unit: '分' },
  create: (ctx) => new HotdogCatch(ctx),
})
