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
  ARROWS,
  BEAT_MS,
  BPM,
  DanceCopyLogic,
  generateChart,
  chartForTrack,
  generateMusic,
  JUDGMENT_LABEL,
  LEAD_MS,
  type Judgment,
  type Note,
  type Tone,
} from './logic'
import { buildDiscoScene, type DiscoSceneRefs } from './scene3d'

const PODIUM_SEC = 5.5
const LANE_COLOR = ['#ff4d6d', '#3a86ff', '#2ec27e', '#ffd23f'] // 與手機按鈕顏色相同（左到右）
const LANE_HEX = [0xff4d6d, 0x3a86ff, 0x2ec27e, 0xffd23f]
const J_COLOR: Record<Judgment | 'break', string> = {
  perfect: '#ffd23f',
  great: '#3ddc84',
  good: '#4cc9f0',
  miss: '#ff6b6b',
  break: '#cbd5e1',
}

// 1280×720 LED 大螢幕右半邊四軌譜面參數
const SCR_W = 1280
const SCR_H = 720
const HW_LEFT = 560
const HW_RIGHT = 1236
const HW_TOP = 38
const HW_BOTTOM = 682
const TARGET_Y = 126
const PX_PER_MS = 0.36 // 箭頭往上捲的速度

// 真實手機連線與派對體感用的寬鬆判定視窗（保留 logic.ts 預設 60/120/200 供單元測試）
const PARTY_WINDOW = { perfect: 95, great: 190, good: 320 } as const

interface DanceMoveState {
  until: number
  anim: Parameters<three.PartyCharacter['setAnimation']>[0]
  speed: number
  facing: number
  tiltZ: number
  offsetX: number
  offsetY: number
  isError: boolean
}

interface PhoneFeedbackPayload {
  text: string
  color: string
  sub?: string
  kind: 'perfect' | 'great' | 'good' | 'partial' | 'miss'
  lane?: number
  seq: number
}

interface RecentFeedback {
  name: string
  hex: string
  judgment: Judgment | 'break'
  combo: number
  at: number
}

class DanceCopy implements MiniGame {
  private logic!: DanceCopyLogic
  private tones: Tone[] = []
  private engine!: three.PartyThreeEngine
  private disco!: DiscoSceneRefs
  private particles!: three.ParticleSystem
  private hud!: Canvas2D

  private now = 0
  private startMs = 0
  private started = false
  private preTime = 0
  private preLastMs = 0
  private destroyed = false
  private podiumStartAt: number | null = null
  private feedbackSeq = 0

  // 3D 舞步互動與大螢幕回饋狀態
  private danceMoves = new Map<string, DanceMoveState>()
  private laneFlash = [0, 0, 0, 0]
  private recentFeedback: RecentFeedback | null = null
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    const music = this.ctx.music
    const chart = music
      ? chartForTrack(this.ctx.random, music.beats, Math.min(this.ctx.duration, music.track.duration))
      : generateChart(this.ctx.random)
    this.tones = generateMusic(chart, this.ctx.random)
    if(this.ctx.music)this.tones=[]
    this.logic = new DanceCopyLogic(
      this.ctx.players.map((p) => p.id),
      chart,
      this.ctx.options?.comboAt,
      PARTY_WINDOW,
    )

    // 1. 建立 Three.js 3D 迪斯可夜店氛圍引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x0e0426,
      skyBottom: 0x3b0764,
      fogColor: 0x1a083d,
      fogNear: 48,
      fogFar: 140,
      fov: 44,
    })

    // 2. 建立 3D 迪斯可霓虹舞廳舞台與頒獎台
    this.disco = buildDiscoScene(this.ctx.players)
    this.engine.scene.add(this.disco.stage.root)
    this.engine.scene.add(this.disco.podium.group)

    // 3. 3D 粒子系統（星光火花與高連擊彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始預覽鏡頭位置
    const { pos, look } = this.stageCameraTargets()
    this.camPos.set(pos.x + 4.8, pos.y + 3.4, pos.z + 3.6)
    this.camLook.copy(look)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 初次繪製 LED 大螢幕
    this.renderLedScreen(0)

    // 賽前預覽運鏡與角色呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt

      const beatPulse = Math.max(0, 1 - ((this.preTime * 2) % 1) * 2.5)
      this.disco.updateAmbient(dt, this.preTime, Math.floor(this.preTime * 2), beatPulse)
      this.disco.stage.chars.forEach((ch) => {
        ch.setAnimation('dance', 0.85)
        ch.update(dt)
      })
      this.updateIntroCamera(dt)
      this.renderLedScreen(0)
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  private buildPhoneVisual() {
    return {
      kind: 'rhythm' as const,
      title: '舞步節拍同步軌道（看手機就能踩點！）',
      originMs: this.startMs,
      lanes: 4,
      laneLabels: [
        { label: '↑', color: '#ff4d6d' },
        { label: '↓', color: '#3a86ff' },
        { label: '←', color: '#2ec27e' },
        { label: '→', color: '#ffd23f' },
      ],
      lookaheadMs: 1700,
      notes: this.logic.chart.flatMap((n) => n.lanes.map((lane) => ({ t: n.t, lane }))),
    }
  }

  start() {
    this.startMs = this.ctx.now() - this.ctx.gameTime() * 1000
    this.ctx.audio.setRhythmTrack?.(this.tones)
    this.started = true
    // 開賽立刻讓所有舞台角色開始熱舞
    this.disco.stage.chars.forEach((ch) => ch.setAnimation('dance', 1.15))
    this.ctx.sendToPlayers({
      prompt: '🔴↑　🔵↓　🟢←　🟡→（雙押同時按兩顆）',
      locked: false,
      score: '0 分・連擊 0',
      phoneVisual: this.buildPhoneVisual(),
    })
  }

  private songMs() {
    return this.started ? this.ctx.gameTime() * 1000 : 0
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'beat' || !this.started || this.podiumStartAt !== null) return
    const song = this.songMs()
    const rawAt = this.ctx.inputTime(input) - this.startMs
    // 若手機時鐘嚴重異常偏移超過 1500ms，才退回主機當下曲目時間；保留 ±350ms 拍點校正與網路延遲補償
    const at = Number.isFinite(rawAt) && Math.abs(rawAt - song) <= 1500 ? Math.max(0, rawAt) : song
    const lane = Number(input.inputData?.lane)
    const r = this.logic.hit(input.playerId, lane, at)
    const player = this.ctx.player(input.playerId)
    const st = this.logic.players.get(input.playerId)

    if (r.kind === 'judged') {
      const cueScale = [523, 587, 659, 784]
      for (const l of r.lanes) {
        this.laneFlash[l] = song
        this.ctx.audio.beep(cueScale[l] ?? 523, 0.05, 'triangle', r.judgment === 'perfect' ? 0.075 : 0.055)
      }
      this.triggerDanceHit(input.playerId, r.lanes, r.judgment, song, st?.combo ?? 0)
      if (player) {
        this.recentFeedback = {
          name: player.name,
          hex: player.hex,
          judgment: r.judgment,
          combo: st?.combo ?? 0,
          at: song,
        }
      }
      const label = r.judgment === 'perfect' ? 'PERFECT!' : r.judgment === 'great' ? 'GREAT' : 'GOOD'
      this.pushFeedback(input.playerId, {
        text: `${label} +${r.points}`,
        sub: (st?.combo ?? 0) >= 2 ? `${st?.combo} 連擊` : undefined,
        color: J_COLOR[r.judgment],
        kind: r.judgment,
        lane: Number.isInteger(lane) ? lane : r.lanes[0],
        seq: ++this.feedbackSeq,
      })
    } else if (r.kind === 'partial') {
      const cueScale = [523, 587, 659, 784]
      this.ctx.audio.beep(cueScale[r.lane] ?? 523, 0.04, 'sine', 0.04)
      this.laneFlash[r.lane] = song
      const ch = this.disco.stage.chars.get(input.playerId)
      if (ch) {
        this.particles.spawnSparks(ch.root.position.x, 1.35, ch.root.position.z, LANE_HEX[r.lane] ?? 0xffffff, 4)
      }
      if (player) this.disco.flashPlayer(input.playerId, player.hex, false)
      this.pushFeedback(input.playerId, {
        text: '雙押 1/2！',
        sub: '快按另一顆',
        color: '#c084fc',
        kind: 'partial',
        lane: r.lane,
        seq: ++this.feedbackSeq,
      })
    } else if (r.kind === 'empty') {
      this.ctx.audio.beep(160, 0.05, 'triangle', 0.04)
      this.triggerDanceError(input.playerId, song)
      if (player) {
        this.recentFeedback = {
          name: player.name,
          hex: player.hex,
          judgment: 'break',
          combo: 0,
          at: song,
        }
      }
      const reason = this.logic.diagnoseEmpty(input.playerId, lane, at)
      const reasonText =
        reason === 'wrong-lane'
          ? '按錯方向！'
          : reason === 'early'
            ? '太早了！'
            : reason === 'late'
              ? '太晚了！'
              : '空拍'
      this.pushFeedback(input.playerId, {
        text: reasonText,
        color: '#ff6b6b',
        kind: 'miss',
        lane: Number.isInteger(lane) ? lane : undefined,
        seq: ++this.feedbackSeq,
      })
    }
  }

  private triggerDanceHit(playerId: string, lanes: number[], judgment: Judgment, song: number, combo: number) {
    const ch = this.disco.stage.chars.get(playerId)
    const player = this.ctx.player(playerId)
    if (!ch || !player) return

    let anim: Parameters<three.PartyCharacter['setAnimation']>[0] = 'dance'
    let speed = 1.32
    let facing = 0
    let tiltZ = 0
    let offsetX = 0
    let offsetY = 0

    if (lanes.length > 1) {
      // 雙押：高舉雙手勝利慶祝
      anim = 'victory'
      speed = 1.25
      offsetY = 0.16
    } else {
      const l = lanes[0]
      if (l === 0) {
        // ↑ 高舉歡呼跳躍
        anim = judgment === 'perfect' ? 'cheer' : 'jump'
        speed = 1.25
        offsetY = 0.14
      } else if (l === 1) {
        // ↓ 節奏加速蹲點熱舞
        anim = 'dance'
        speed = 1.48
        offsetY = -0.05
      } else if (l === 2) {
        // ← 向左轉身滑步熱舞
        anim = 'dance'
        speed = 1.35
        facing = -0.58
        tiltZ = 0.14
        offsetX = -0.35
      } else {
        // → 向右轉身滑步熱舞
        anim = 'dance'
        speed = 1.35
        facing = 0.58
        tiltZ = -0.14
        offsetX = 0.35
      }
    }

    this.danceMoves.set(playerId, {
      until: song + 680,
      anim,
      speed,
      facing,
      tiltZ,
      offsetX,
      offsetY,
      isError: false,
    })

    this.disco.flashPlayer(playerId, player.hex, false)
    const sparkColor = LANE_HEX[lanes[0]] ?? 0xffd23f
    const sparkCount = judgment === 'perfect' ? 14 : judgment === 'great' ? 9 : 6
    this.particles.spawnSparks(ch.root.position.x, 1.45, ch.root.position.z, sparkColor, sparkCount)

    // 高連擊或 Perfect 高連擊噴彩紙
    if ((combo >= 5 && combo % 5 === 0) || (combo >= 10 && judgment === 'perfect')) {
      this.particles.spawnConfetti(ch.root.position.x, 2.7, ch.root.position.z, 18)
    }
  }

  private triggerDanceError(playerId: string, song: number) {
    this.danceMoves.set(playerId, {
      until: song + 340,
      anim: 'hit',
      speed: 1.35,
      facing: 0,
      tiltZ: 0,
      offsetX: 0,
      offsetY: 0,
      isError: true,
    })
    this.disco.flashPlayer(playerId, 0xff2a4b, true)
  }

  private pushFeedback(id: string, feedback: PhoneFeedbackPayload) {
    const p = this.logic.players.get(id)
    if (!p) return
    this.ctx.sendToPlayers(
      {
        score: `${p.score} 分・連擊 ${p.combo}`,
        feedback,
      },
      [id],
    )
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))
    const song = this.songMs()

    // 判斷是否進入 3.0 秒 3D 頒獎台階段
    if (this.started && this.podiumStartAt === null && this.logic.isOver(song, now, this.ctx.duration)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      const beatPulse = Math.max(0, 1 - ((elapsed * 2) % 1) * 2.5)
      this.disco.updateAmbient(safeDt, now, Math.floor(elapsed * 2), beatPulse)
      this.disco.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.disco.stage.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      // 保留原本節拍音軌與掃描 Miss 規則
      const missed = this.logic.sweep(song, 180 / (this.ctx.timeScale ?? 1))
      for (const id of missed) {
        this.triggerDanceError(id, song)
        this.pushFeedback(id, {
          text: 'MISS',
          color: '#ff6b6b',
          kind: 'miss',
          seq: ++this.feedbackSeq,
        })
      }

      const relSong = song - LEAD_MS
      const beatIndex = this.ctx.music ? Math.max(0,this.ctx.music.indexAt(song/1000)) : Math.floor(Math.max(0, relSong) / BEAT_MS)
      const beatFrac = this.ctx.music ? this.ctx.music.phase(song/1000) : (((relSong % BEAT_MS) + BEAT_MS) % BEAT_MS) / BEAT_MS
      const beatPulse = song > 0 ? Math.max(0, 1 - beatFrac * 2.8) : 0

      this.disco.updateAmbient(safeDt, now, beatIndex, beatPulse)
      this.updateDancers(safeDt, song, beatPulse)
      this.updateStageCamera(safeDt, beatPulse)
      this.particles.update(safeDt)
      this.renderLedScreen(song)
    } else {
      this.disco.updateAmbient(0, 0, 0, 0)
      this.disco.stage.chars.forEach((ch) => ch.update(0))
      this.renderLedScreen(0)
    }

    this.engine.render()
    this.renderHud()
  }

  private updateDancers(dt: number, song: number, beatPulse: number) {
    const k = Math.min(1, dt * 14)
    this.ctx.players.forEach((p) => {
      const ch = this.disco.stage.chars.get(p.id)
      const base = this.disco.playerBasePos.get(p.id)
      if (!ch || !base) return

      const mv = this.danceMoves.get(p.id)
      if (mv && song < mv.until) {
        ch.setAnimation(mv.anim, mv.speed)
        const targetFacing = mv.isError ? Math.sin(song * 0.045) * 0.35 : mv.facing
        ch.setFacing(targetFacing)
        ch.root.rotation.z = THREE.MathUtils.lerp(ch.root.rotation.z, mv.tiltZ, k)
        ch.root.position.x = THREE.MathUtils.lerp(ch.root.position.x, base.x + mv.offsetX, k)
        ch.root.position.y = THREE.MathUtils.lerp(ch.root.position.y, base.y + mv.offsetY + beatPulse * 0.06, k)
      } else {
        // 音樂進行中全程跳真實動捕舞步，不再站著發呆
        ch.setAnimation('dance', 1.15)
        ch.setFacing(Math.sin(song * 0.0022) * 0.14)
        ch.root.rotation.z = THREE.MathUtils.lerp(ch.root.rotation.z, 0, k)
        ch.root.position.x = THREE.MathUtils.lerp(ch.root.position.x, base.x, k)
        // 隨節拍彈性律動
        ch.root.position.y = THREE.MathUtils.lerp(ch.root.position.y, base.y + beatPulse * 0.1, k)
      }
      ch.update(dt)
    })
  }

  private stageCameraTargets() {
    const n = this.ctx.players.length
    const extraZ = n >= 7 ? 1.5 : n >= 5 ? 0.7 : 0
    return {
      pos: new THREE.Vector3(0, 5.15, 14.3 + extraZ),
      look: new THREE.Vector3(0, 4.15, -1.8),
    }
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    const { pos, look } = this.stageCameraTargets()
    const startPos = new THREE.Vector3(pos.x + 4.8, pos.y + 3.4, pos.z + 3.6)
    const startLook = new THREE.Vector3(0, 4.6, -2.5)
    this.camPos.lerpVectors(startPos, pos, ease)
    this.camLook.lerpVectors(startLook, look, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updateStageCamera(dt: number, beatPulse: number) {
    const { pos, look } = this.stageCameraTargets()
    const desiredPos = new THREE.Vector3(pos.x, pos.y + beatPulse * 0.06, pos.z - beatPulse * 0.12)
    this.camPos.lerp(desiredPos, Math.min(1, dt * 6))
    this.camLook.lerp(look, Math.min(1, dt * 6))
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private enterPodium(now: number) {
    this.ctx.audio.setRhythmTrack?.([])
    this.podiumStartAt = now
    this.ctx.music?.stop()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 舞步大賽結束！頒獎典禮！', locked: true })

    // 重設舞步傾斜角度，再交由 PodiumRig 擺上頒獎台
    this.disco.stage.chars.forEach((ch) => {
      ch.root.rotation.z = 0
    })
    const ranks = this.getRankItems()
    this.disco.podium.placeCharacters(ranks, this.disco.stage.chars, this.particles)
  }

  private getRankItems(): three.RankItem[] {
    const details: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const st = this.logic.players.get(p.id)
      if (!st) return
      details[p.id] = st.combo >= 3 ? `${st.score}分 🔥${st.combo}` : `${st.score} 分`
    })
    return three.rankByScores(this.ctx.players, this.logic.scores(), details)
  }

  /** 繪製 16:9 巨型 3D LED 舞步大螢幕（1280×720 CanvasTexture） */
  private renderLedScreen(song: number) {
    const g = this.disco.stage.screenCtx
    if (!g) return

    // 背景深紫霓虹漸層
    const bg = g.createLinearGradient(0, 0, SCR_W, SCR_H)
    bg.addColorStop(0, '#16083a')
    bg.addColorStop(0.5, '#2b0b5e')
    bg.addColorStop(1, '#4c0a4a')
    g.fillStyle = bg
    g.fillRect(0, 0, SCR_W, SCR_H)

    // 節拍律動等化器光條（背景裝飾）
    const rel = song - LEAD_MS
    const pulse = this.ctx.music ? this.ctx.music.pulse(song/1000) : song > 0 ? Math.max(0, 1 - (((rel % BEAT_MS) + BEAT_MS) % BEAT_MS) / 180) : 0.2
    for (let i = 0; i < 16; i++) {
      const bh = 36 + Math.abs(Math.sin(song * 0.004 + i * 0.7)) * (80 + pulse * 60)
      g.fillStyle = `rgba(255, 255, 255, ${0.06 + pulse * 0.05})`
      g.fillRect(24 + i * 32, SCR_H - bh, 22, bh)
    }

    // 左半邊：示範舞者 + 倒數 + 接下來預告
    this.renderScreenDancer(g, song)

    // 右半邊：四軌彩色舞步節拍軌道與判定線
    this.renderScreenHighway(g, song, pulse)

    // 即時 Perfect / Great / Good / Miss 霓虹回饋
    if (this.recentFeedback && song - this.recentFeedback.at < 780) {
      const age = song - this.recentFeedback.at
      const alpha = Math.max(0, 1 - age / 780)
      const scale = age < 120 ? 1 + (1 - age / 120) * 0.22 : 1
      const label =
        this.recentFeedback.judgment === 'break'
          ? '連擊中斷'
          : JUDGMENT_LABEL[this.recentFeedback.judgment]
      const col = J_COLOR[this.recentFeedback.judgment]
      const cx = (HW_LEFT + HW_RIGHT) / 2
      const cy = 246 - age * 0.04

      g.save()
      g.globalAlpha = alpha
      g.translate(cx, cy)
      g.scale(scale, scale)
      draw.roundRect(g, -220, -44, 440, 88, 28, 'rgba(10, 5, 30, 0.84)', col, 4)
      draw.text(g, label, 0, -8, 44, col)
      const sub =
        this.recentFeedback.combo >= 2
          ? `${this.recentFeedback.name.slice(0, 6)}・${this.recentFeedback.combo} 連擊！`
          : this.recentFeedback.name.slice(0, 8)
      draw.text(g, sub, 0, 26, 22, '#ffffff')
      g.restore()
    }

    // 倒數 4, 3, 2, 1 與謝幕提示
    if (this.started && song < LEAD_MS) {
      const activeBeatMs = this.ctx.music ? 60000 / this.ctx.music.bpm : BEAT_MS
      const num = Math.ceil((LEAD_MS - song) / activeBeatMs)
      draw.roundRect(g, 190, 220, 180, 180, 90, 'rgba(15, 23, 42, 0.78)', '#ffd23f', 6)
      draw.text(g, `${num}`, 280, 314, 118, '#ffd23f')
    } else if (this.started && song > this.logic.lastNoteMs + 300) {
      draw.roundRect(g, 58, 250, 444, 108, 30, 'rgba(15, 23, 42, 0.84)', '#ffd23f', 5)
      draw.text(g, '🎉 完美謝幕！', 280, 306, 54, '#ffd23f')
    }

    this.disco.stage.screenTex.needsUpdate = true
  }

  private renderScreenDancer(g: CanvasRenderingContext2D, song: number) {
    const chart = this.logic.chart
    let cur: Note | null = null
    for (const n of chart) {
      if (n.t > song) break
      cur = n
    }
    const active = cur && song - cur.t < 380 ? cur : null
    const k = active ? Math.max(0, 1 - (song - active.t) / 380) : 0
    const lanes = active ? active.lanes : []
    const up = lanes.includes(0)
    const down = lanes.includes(1)
    const left = lanes.includes(2)
    const right = lanes.includes(3)

    // 示範舞者光圈地板
    draw.roundRect(g, 30, 38, 500, 520, 28, 'rgba(10, 4, 34, 0.56)', 'rgba(247, 37, 133, 0.55)', 3)
    draw.text(g, `💃 領舞示範　BPM ${Math.round(this.ctx.music?.bpm??BPM)}`, 280, 76, 28, '#fde047')

    const bob = song > 0 ? Math.abs(Math.sin((this.ctx.music ? this.ctx.music.phase(song/1000) : (song - LEAD_MS) / BEAT_MS) * Math.PI)) * 9 : 0
    const cx = 265 + (right ? 52 : 0) * k - (left ? 52 : 0) * k
    const cy = 325 - (up ? 46 : 0) * k + (down ? 38 : 0) * k + bob
    const hip = { x: cx, y: cy + 54 }
    const neck = { x: cx + ((right ? 12 : 0) - (left ? 12 : 0)) * k, y: cy - 62 }

    // 聚光燈圈
    g.fillStyle = active ? 'rgba(255, 210, 63, 0.22)' : 'rgba(56, 189, 248, 0.14)'
    g.beginPath()
    g.ellipse(265, 472, 135, 32, 0, 0, Math.PI * 2)
    g.fill()

    const line = (x1: number, y1: number, x2: number, y2: number) => {
      g.beginPath()
      g.moveTo(x1, y1)
      g.lineTo(x2, y2)
      g.stroke()
    }

    g.lineCap = 'round'
    // 腿
    g.strokeStyle = '#f8fafc'
    g.lineWidth = 16
    const spread = down ? 60 * k + 26 : 26
    const footY = 460 - (up ? 36 : 0) * k
    line(hip.x, hip.y, hip.x - spread - (left ? 44 * k : 0), footY)
    line(hip.x, hip.y, hip.x + spread + (right ? 44 * k : 0), footY)

    // 身體
    g.strokeStyle = active ? LANE_COLOR[lanes[0]] : '#ffd23f'
    g.lineWidth = 24
    line(hip.x, hip.y, neck.x, neck.y)

    // 手臂
    g.strokeStyle = '#ffffff'
    g.lineWidth = 15
    const sh = { x: neck.x, y: neck.y + 14 }
    const lArm = up ? [-46, -98] : left ? [-106, -8] : down ? [-72, 54] : [-48, 50]
    const rArm = up ? [46, -98] : right ? [106, -8] : down ? [72, 54] : [48, 50]
    const lerpArm = (a: number[], base: number[]) => [base[0] + (a[0] - base[0]) * k, base[1] + (a[1] - base[1]) * k]
    const la = active ? lerpArm(lArm, [-48, 50]) : [-48, 50 - bob]
    const ra = active ? lerpArm(rArm, [48, 50]) : [48, 50 - bob]
    line(sh.x, sh.y, sh.x + la[0], sh.y + la[1])
    line(sh.x, sh.y, sh.x + ra[0], sh.y + ra[1])

    // 頭
    g.beginPath()
    g.arc(neck.x, neck.y - 36, 36, 0, Math.PI * 2)
    g.fillStyle = '#ffe0bd'
    g.fill()
    g.lineWidth = 5
    g.strokeStyle = '#ffffff'
    g.stroke()
    draw.text(g, active ? '😆' : '😊', neck.x, neck.y - 34, 44)

    // 目前舞步大箭頭
    if (active) {
      g.save()
      g.globalAlpha = k
      draw.text(g, active.lanes.map((l) => ARROWS[l]).join(''), 445, 210, 92, LANE_COLOR[active.lanes[0]])
      g.restore()
    }

    // 下方「接下來」預告列
    const next = chart.filter((n) => n.t > song).slice(0, 4)
    draw.roundRect(g, 30, 580, 500, 102, 22, 'rgba(10, 4, 34, 0.72)', 'rgba(255,255,255,0.22)', 2.5)
    draw.text(g, '接下來', 52, 632, 26, '#e2e8f0', 'left')
    next.forEach((n, i) => {
      const x = 188 + i * 96
      n.lanes.forEach((l, j) => {
        const ox = x + j * 34 - (n.lanes.length - 1) * 17
        draw.text(g, ARROWS[l], ox, 632, 42, LANE_COLOR[l])
      })
    })
  }

  private renderScreenHighway(g: CanvasRenderingContext2D, song: number, pulse: number) {
    const colW = (HW_RIGHT - HW_LEFT) / 4
    draw.roundRect(
      g,
      HW_LEFT - 12,
      HW_TOP - 8,
      HW_RIGHT - HW_LEFT + 24,
      HW_BOTTOM - HW_TOP + 16,
      26,
      'rgba(8, 2, 28, 0.78)',
      'rgba(56, 189, 248, 0.55)',
      3.5,
    )

    // 四條軌道分隔線與頂端判定框
    for (let l = 0; l < 4; l++) {
      const x = HW_LEFT + colW * l + colW / 2
      if (l > 0) {
        g.strokeStyle = 'rgba(255, 255, 255, 0.12)'
        g.lineWidth = 2
        g.beginPath()
        g.moveTo(HW_LEFT + colW * l, HW_TOP + 8)
        g.lineTo(HW_LEFT + colW * l, HW_BOTTOM - 8)
        g.stroke()
      }

      const hitGlow = song > 0 && song - this.laneFlash[l] < 160 ? 1 - (song - this.laneFlash[l]) / 160 : 0
      const fill = hitGlow > 0 ? `rgba(255, 255, 255, ${(0.14 + hitGlow * 0.34).toFixed(2)})` : 'rgba(255,255,255,0.08)'
      draw.roundRect(g, x - 62, TARGET_Y - 46, 124, 92, 20, fill, LANE_COLOR[l], 5 + pulse * 4 + hitGlow * 4)
      draw.text(g, ARROWS[l], x, TARGET_Y + 2, 58, hitGlow > 0 ? '#ffffff' : 'rgba(255,255,255,0.62)')
    }

    // 捲動音符箭頭
    g.save()
    g.beginPath()
    g.rect(HW_LEFT - 8, HW_TOP, HW_RIGHT - HW_LEFT + 16, HW_BOTTOM - HW_TOP)
    g.clip()
    for (const n of this.logic.chart) {
      const y = TARGET_Y + (n.t - song) * PX_PER_MS
      if (y > HW_BOTTOM + 60) break
      if (y < HW_TOP - 60) continue
      const xs = n.lanes.map((l) => HW_LEFT + colW * l + colW / 2)
      if (xs.length > 1) {
        g.fillStyle = 'rgba(255,255,255,0.85)'
        g.fillRect(Math.min(...xs), y - 8, Math.abs(xs[1] - xs[0]), 16)
      }
      n.lanes.forEach((l, i) => {
        draw.roundRect(g, xs[i] - 54, y - 40, 108, 80, 18, LANE_COLOR[l], '#ffffff', 4)
        draw.text(g, ARROWS[l], xs[i], y + 2, 56, '#ffffff')
      })
    }
    g.restore()
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.getRankItems()

    if (this.podiumStartAt === null) {
      // 頂部倒數條
      const remaining = Math.max(0, this.ctx.duration - this.now)
      draw.timerBar(g, remaining, this.ctx.duration)

      // 左上補充膠囊（放於 y >= 86，絕不與主持人工具列重疊）
      draw.roundRect(g, 36, 88, 356, 56, 28, 'rgba(15, 23, 42, 0.78)', '#f72585', 3)
      draw.text(g, `💃 舞步模仿・BPM ${Math.round(this.ctx.music?.bpm??BPM)}`, 214, 117, 26, '#ffffff')

      // 底部共用即時排名條（2～8 人不重疊）
      three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
    } else {
      // 3D 頒獎台 HUD
      three.drawPodiumHud(g, '舞步模仿頒獎典禮', this.ctx.players, ranks, width, height)
    }
  }

  pause() {}

  resume() {}

  onPlayerDisconnected() {
    // 沒有連續輸入；斷線的人之後的音符自然記為 Miss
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
  gameId: '033-dance-copy',
  thumbnail: '💃',
  instructions: ({ comboAt }) => [
    '手機從左到右是紅↑、藍↓、綠←、黃→。',
    '箭頭升到框框就按。兩個連在一起要一起按。',
    '越準分數越高，依序得 300、200 或 100 分。',
    comboAt ? `連續按對，第 ${comboAt + 1} 拍起多 10%。亂按會斷連擊。` : '連續按對有加分，亂按會斷連擊。',
  ],
  controller: {
    type: 'rhythm',
    lanes: 4,
    buttons: [
      { id: '0', label: '↑' },
      { id: '1', label: '↓' },
      { id: '2', label: '←' },
      { id: '3', label: '→' },
    ],
  },
  scoring: { unit: '分' },
  create: (ctx) => new DanceCopy(ctx),
})
