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
  BPM,
  generateChart,
  chartForTrack,
  generateMusic,
  JUDGMENT_LABEL,
  KitchenRhythmLogic,
  LEAD_MS,
  type Judgment,
  type Tone,
} from './logic'
import { buildKitchenStage, type KitchenStageRefs } from './scene3d'

const PODIUM_SEC = 5.5
// 真實跨裝置手機連線的派對判定視窗（保留 logic.ts 預設 60/120/200 供單元測試）
const PARTY_WINDOW = { perfect: 95, great: 190, good: 320 } as const

// 中央 1280×720 3D LED 節拍菜單大螢幕佈局參數
const SCR_W = 1280
const SCR_H = 720
const SCR_JUDGE_X = 276
const SCR_PX_PER_MS = 0.54
const SCR_HW_TOP = 114
const SCR_HW_ROW = 152

const LANE_COLOR = ['#ff4d6d', '#3a86ff', '#2ec27e'] // 與手機三鍵顏色一致
const LANE_GLOW = ['rgba(255,77,109,0.28)', 'rgba(58,134,255,0.28)', 'rgba(46,194,126,0.28)']
const LANE_ICON = ['🔪', '🥄', '🍳']
const LANE_NAME = ['切', '攪', '翻']
const J_COLOR: Record<Judgment | 'break', string> = {
  perfect: '#ffd23f',
  great: '#3ddc84',
  good: '#4cc9f0',
  miss: '#ff6b6b',
  break: '#cbd5e1',
}

class KitchenRhythm implements MiniGame {
  private logic!: KitchenRhythmLogic
  private tones: Tone[] = []

  private engine!: three.PartyThreeEngine
  private kitchen!: KitchenStageRefs
  private particles!: three.ParticleSystem
  private podium!: three.PodiumRig
  private hud!: Canvas2D

  private now = 0
  private startMs = 0
  private started = false
  private preTime = 0
  private preLastMs = 0
  private destroyed = false
  private podiumStartAt: number | null = null
  private finaleCheered = false

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  private animHold = new Map<string, number>()
  private laneFlash = [0, 0, 0]
  private feedbackSeq = 0

  constructor(private ctx: GameContext) {}

  initialize() {
    const music = this.ctx.music
    const chart = music
      ? chartForTrack(this.ctx.random, music.beats, Math.min(this.ctx.duration, music.track.duration))
      : generateChart(this.ctx.random)
    this.tones = generateMusic(chart, this.ctx.random)
    if(this.ctx.music)this.tones=[]
    this.logic = new KitchenRhythmLogic(
      this.ctx.players.map((p) => p.id),
      chart,
      this.ctx.options?.comboAt,
      PARTY_WINDOW,
    )

    // 1. 建立共用 Three.js 3D 引擎（溫暖明亮的節奏廚房派對燈光）
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0xea580c,
      skyBottom: 0xfef3c7,
      fogColor: 0xfde68a,
      fogNear: 42,
      fogFar: 135,
      fov: 44,
    })

    // 2. 串接 019 專屬 3D 節奏廚房舞台（16:9 巨型 LED 螢幕 + 廚師帽大廚 + 砧板 + 鍋爐 + 蔬菜籃）
    this.kitchen = buildKitchenStage(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.kitchen.stage.root)

    // 3. 3D 粒子系統（切菜星光與頒獎彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 3D 頒獎台（置於偏遠區域，賽後 3.0 秒切換鏡頭）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 5. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始預覽鏡頭位置（從斜上方俯瞰廚房舞台）
    this.camPos.set(-8.5, 9.8, 19.5)
    this.camLook.set(0, 4.0, -1.2)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    this.renderLedScreen(0, 0)

    // 倒數預覽階段：執行平順開場運鏡與角色呼吸/鍋爐熱氣動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt

      const previewPulse = Math.max(0, Math.sin(this.preTime * Math.PI * (BPM / 60)))
      this.kitchen.update(dt, this.preTime, previewPulse * 0.5)
      this.kitchen.stage.chars.forEach((ch) => ch.update(dt))
      this.updateIntroCamera(dt)
      this.renderLedScreen(0, previewPulse * 0.5)
      this.engine.render()
      this.renderHud(0)
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.startMs = this.ctx.now() - this.ctx.gameTime() * 1000
    this.ctx.audio.setRhythmTrack?.(this.tones)
    this.started = true
    // 不啟動額外 BGM，保留原節拍音軌清晰節奏
    this.ctx.sendToPlayers({
      prompt: '🔴🔪 切　🔵🥄 攪　🟢🍳 翻',
      locked: false,
      score: '0 分',
      phoneVisual: {
        kind: 'rhythm',
        title: '料理節拍同步軌道',
        originMs: this.startMs,
        lanes: 3,
        laneLabels: [
          { label: '🔪', color: '#ff4d6d' },
          { label: '🥄', color: '#3a86ff' },
          { label: '🍳', color: '#2ec27e' },
        ],
        lookaheadMs: 1700,
        notes: this.logic.chart.map((n) => ({ t: n.t, lane: n.lane })),
      },
    })
  }

  private songMs() {
    return this.started ? this.ctx.gameTime() * 1000 : 0
  }

  private beatPulse(song: number) {
    if (!this.started || song <= 0) return 0
    return this.ctx.music ? this.ctx.music.pulse(song/1000) : Math.max(0, 1 - ((((song - LEAD_MS) % BEAT_MS) + BEAT_MS) % BEAT_MS) / 180)
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'beat' || !this.started || this.podiumStartAt !== null) return
    const song = this.songMs()
    const rawAt = this.ctx.inputTime(input) - this.startMs
    const at = Number.isFinite(rawAt) && Math.abs(rawAt - song) <= 1500 ? Math.max(0, rawAt) : song
    const r = this.logic.hit(input.playerId, Number(input.inputData?.lane), at)
    if (r.kind === 'ignored') return

    const ch = this.kitchen.stage.chars.get(input.playerId)
    const st = this.kitchen.stations.get(input.playerId)
    const stats = this.logic.players.get(input.playerId)

    if (r.kind === 'judged') {
      const isPerfect = r.judgment === 'perfect'
      this.laneFlash[r.lane] = Math.max(this.laneFlash[r.lane], isPerfect ? 1 : 0.7)
      this.kitchen.triggerHit(input.playerId, r.lane, isPerfect)
      if (r.lane === 0) this.ctx.audio.beep(isPerfect ? 1047 : 880, 0.035, 'triangle', 0.065)
      else if (r.lane === 1) this.ctx.audio.beep(isPerfect ? 659 : 587, 0.06, 'sine', 0.07)
      else this.ctx.audio.beep(isPerfect ? 240 : 200, 0.08, 'triangle', 0.085)

      // 依軌道切換對應大廚料理動作：切(attack) / 攪(swing) / 翻(jump)
      if (ch) {
        const anim = r.lane === 0 ? 'attack' : r.lane === 1 ? 'swing' : 'jump'
        ch.setAnimation(anim, isPerfect ? 1.5 : 1.3)
        this.animHold.set(input.playerId, 0.42)
      }

      // 食材切片與星光粒子特效
      if (st) {
        const sparkColor = isPerfect ? 0xffd23f : r.judgment === 'great' ? 0x3ddc84 : 0x4cc9f0
        this.particles.spawnSparks(st.boardPos.x, st.boardPos.y + 0.35, st.boardPos.z, sparkColor, isPerfect ? 10 : 5)
        if (stats && stats.combo > 0 && stats.combo % 10 === 0) {
          this.particles.spawnConfetti(st.x, 2.8, st.z, 22)
        }
      }
    } else if (r.kind === 'empty') {
      this.ctx.audio.beep(150, 0.05, 'triangle', 0.04)
      this.kitchen.triggerMiss(input.playerId)
      if (ch) {
        ch.setAnimation('hit', 1.15)
        this.animHold.set(input.playerId, 0.45)
      }
    }

    const grade = r.kind === 'judged' ? r.judgment : 'miss'
    const styles = { perfect: ['完美！', '#fef08a'], great: ['很棒！', '#86efac'], good: ['有打到', '#7dd3fc'], miss: ['未命中', '#fda4af'] }
    const [text, color] = styles[grade]
    this.ctx.sendToPlayers({ score: `${stats!.score} 分・連擊 ${stats!.combo}`,
      feedback: { text, color, kind: grade, lane: Number(input.inputData?.lane), seq: ++this.feedbackSeq } }, [input.playerId])
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))
    const song = this.songMs()
    const pulse = this.beatPulse(song)

    // 軌道閃光衰減
    for (let i = 0; i < 3; i++) {
      if (this.laneFlash[i] > 0) this.laneFlash[i] = Math.max(0, this.laneFlash[i] - safeDt * 4.5)
    }

    // 判斷是否進入賽後 3.0 秒 3D 頒獎台階段
    if (this.started && this.podiumStartAt === null && this.logic.isOver(song, now, this.ctx.duration)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.kitchen.update(safeDt, now, 0)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.kitchen.stage.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      // 1. 掃描錯過音符並觸發 Miss 焦煙、受擊動畫與手機 MISS 提示（不起漣漪）
      const missedIds = this.logic.sweep(song, 180 / (this.ctx.timeScale ?? 1))
      for (const id of missedIds) {
        this.kitchen.triggerMiss(id)
        const ch = this.kitchen.stage.chars.get(id)
        if (ch) {
          ch.setAnimation('hit', 1.1)
          this.animHold.set(id, 0.42)
        }
        const p = this.logic.players.get(id)
        if (p) {
          this.ctx.sendToPlayers(
            {
              score: `${p.score} 分・連擊 ${p.combo}`,
              feedback: { text: 'MISS', color: '#fda4af', kind: 'miss', seq: ++this.feedbackSeq },
            },
            [id],
          )
        }
      }

      // 3. 上菜收尾歡呼
      if (!this.finaleCheered && song > this.logic.lastNoteMs + 300) {
        this.finaleCheered = true
        this.kitchen.stage.chars.forEach((ch) => ch.setAnimation('victory', 1.15))
        this.particles.spawnConfetti(0, 5.2, 1.5, 45)
      }

      // 4. 更新每位大廚動作計時與動畫
      this.kitchen.stage.chars.forEach((ch, id) => {
        if (!this.finaleCheered) {
          const hold = this.animHold.get(id) ?? 0
          if (hold > 0) {
            const next = Math.max(0, hold - safeDt)
            this.animHold.set(id, next)
            if (next === 0) ch.setAnimation('idle', 1)
          }
        }
        ch.update(safeDt)
      })

      this.kitchen.update(safeDt, now, pulse)
      this.particles.update(safeDt)
      this.updateStageCamera(safeDt, pulse)
      this.renderLedScreen(song, pulse)
    } else {
      this.kitchen.update(0, 0, 0)
      this.kitchen.stage.chars.forEach((ch) => ch.update(0))
      this.renderLedScreen(0, 0)
    }

    this.engine.render()
    this.renderHud(song)
  }

  private getRankItems(): three.RankItem[] {
    return three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
  }

  private enterPodium(now: number) {
    this.ctx.audio.setRhythmTrack?.([])
    this.podiumStartAt = now
    this.ctx.music?.stop()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 料理完成！頒獎典禮！', locked: true })

    const ranks = this.getRankItems()
    this.podium.placeCharacters(ranks, this.kitchen.stage.chars, this.particles)
  }

  private mainCameraTargets(pulse: number) {
    const extraZ = Math.max(0, (this.kitchen.span - 8.0) * 0.48)
    const targetPos = new THREE.Vector3(0, 5.05 + pulse * 0.08, 15.2 + extraZ)
    const targetLook = new THREE.Vector3(0, 4.15, -1.6)
    return { targetPos, targetLook }
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    const startPos = new THREE.Vector3(-8.5, 9.8, 19.5)
    const startLook = new THREE.Vector3(0, 4.0, -1.2)
    const { targetPos, targetLook } = this.mainCameraTargets(0)

    this.camPos.lerpVectors(startPos, targetPos, ease)
    this.camLook.lerpVectors(startLook, targetLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updateStageCamera(dt: number, pulse: number) {
    const { targetPos, targetLook } = this.mainCameraTargets(pulse)
    const sway = Math.sin(this.now * 0.65) * 0.45
    targetPos.x += sway
    const k = Math.min(1, dt * 6)
    this.camPos.lerp(targetPos, k)
    this.camLook.lerp(targetLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  /** 繪製中央 16:9 巨型 3D LED 節拍菜單大螢幕（1280×720） */
  private renderLedScreen(song: number, pulse: number) {
    const g = this.kitchen.stage.screenCtx
    if (!g) return

    // 1. 溫暖深可可廚房菜單底色
    const bg = g.createLinearGradient(0, 0, 0, SCR_H)
    bg.addColorStop(0, '#2a160c')
    bg.addColorStop(1, '#431f0f')
    g.fillStyle = bg
    g.fillRect(0, 0, SCR_W, SCR_H)

    // 柔和方格磁磚底紋
    g.strokeStyle = 'rgba(255, 224, 178, 0.06)'
    g.lineWidth = 2
    for (let x = 0; x <= SCR_W; x += 64) {
      g.beginPath()
      g.moveTo(x, 0)
      g.lineTo(x, SCR_H)
      g.stroke()
    }
    for (let y = 0; y <= SCR_H; y += 64) {
      g.beginPath()
      g.moveTo(0, y)
      g.lineTo(SCR_W, y)
      g.stroke()
    }

    // 2. 頂部節拍菜單標題與曲目進度條
    draw.roundRect(g, 24, 18, SCR_W - 48, 76, 20, 'rgba(15, 23, 42, 0.68)', '#f59e0b', 3)
    draw.text(g, `👩‍🍳 節奏廚房菜單　BPM ${Math.round(this.ctx.music?.bpm??BPM)}`, 50, 56, 34, '#fde68a', 'left')

    const totalSongMs = Math.max(1, this.logic.lastNoteMs + 1000)
    const prog = this.started ? Math.min(1, Math.max(0, song / totalSongMs)) : 0
    const barX = 640
    const barY = 44
    const barW = 580
    draw.roundRect(g, barX, barY, barW, 24, 12, 'rgba(255,255,255,0.14)')
    if (prog > 0) {
      draw.roundRect(g, barX, barY, Math.max(24, barW * prog), 24, 12, '#facc15')
    }
    const secLabel = this.started ? `${Math.round(prog * 100)}%` : '準備開火'
    draw.text(g, secLabel, barX + barW - 14, 56, 18, '#0f172a', 'right')

    // 3. 三條節拍軌道底板
    const hwH = SCR_HW_ROW * 3 + 18
    draw.roundRect(g, 24, SCR_HW_TOP - 9, SCR_W - 48, hwH, 24, 'rgba(20, 10, 6, 0.82)', 'rgba(251,191,36,0.45)', 3)

    // 拍點垂直導引線（協助玩家抓準節奏）
    if (this.started) {
      const firstBeat = this.ctx.music ? Math.max(0,this.ctx.music.indexAt((song-300)/1000)) : Math.max(0, Math.floor((song - LEAD_MS - 300) / BEAT_MS))
      for (let b = firstBeat; b < firstBeat + 12; b++) {
        const beatMs = this.ctx.music ? this.ctx.music.beatAt(b)*1000 : LEAD_MS + b * BEAT_MS
        const bx = SCR_JUDGE_X + (beatMs - song) * SCR_PX_PER_MS
        if (bx < SCR_JUDGE_X - 40) continue
        if (bx > SCR_W - 32) break
        const isMeasure = b % 4 === 0
        g.strokeStyle = isMeasure ? 'rgba(253, 224, 71, 0.28)' : 'rgba(255, 255, 255, 0.09)'
        g.lineWidth = isMeasure ? 4 : 2
        g.beginPath()
        g.moveTo(bx, SCR_HW_TOP)
        g.lineTo(bx, SCR_HW_TOP + SCR_HW_ROW * 3)
        g.stroke()
      }
    }

    // 繪製三條軌道、左側按鈕卡、發光判定白圈
    for (let lane = 0; lane < 3; lane++) {
      const cy = SCR_HW_TOP + SCR_HW_ROW * lane + SCR_HW_ROW / 2
      const flash = this.laneFlash[lane]

      g.fillStyle = lane % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.03)'
      g.fillRect(SCR_JUDGE_X - 54, cy - SCR_HW_ROW / 2 + 5, SCR_W - SCR_JUDGE_X + 20, SCR_HW_ROW - 10)

      if (flash > 0.02) {
        g.save()
        g.globalAlpha = flash
        g.fillStyle = LANE_GLOW[lane]
        g.fillRect(SCR_JUDGE_X - 54, cy - SCR_HW_ROW / 2 + 5, SCR_W - SCR_JUDGE_X + 20, SCR_HW_ROW - 10)
        g.restore()
      }

      // 左側彩色按鍵標籤（與手機 3 鍵對應）
      draw.roundRect(g, 42, cy - 52, 166, 104, 22, LANE_COLOR[lane], '#ffffff', 4)
      draw.text(g, `${LANE_ICON[lane]} ${LANE_NAME[lane]}`, 125, cy + 2, 44, '#ffffff')

      // 判定白圈（隨節拍與命中閃耀放大）
      const ringR = 50 + pulse * 6 + flash * 10
      g.beginPath()
      g.arc(SCR_JUDGE_X, cy, ringR, 0, Math.PI * 2)
      g.fillStyle = flash > 0.05 ? LANE_GLOW[lane] : 'rgba(255,255,255,0.08)'
      g.fill()
      g.strokeStyle = flash > 0.15 ? '#fde047' : '#ffffff'
      g.lineWidth = 6 + flash * 3
      g.stroke()
    }

    // 4. 滑動中的食材指令音符
    for (const n of this.logic.chart) {
      const x = SCR_JUDGE_X + (n.t - song) * SCR_PX_PER_MS
      if (x > SCR_W - 10) break
      if (x < SCR_JUDGE_X - 110) continue
      const y = SCR_HW_TOP + SCR_HW_ROW * n.lane + SCR_HW_ROW / 2
      const alpha = x < SCR_JUDGE_X - 35 ? Math.max(0, 1 - (SCR_JUDGE_X - 35 - x) / 75) : 1

      g.save()
      g.globalAlpha = alpha
      g.beginPath()
      g.arc(x, y, 45, 0, Math.PI * 2)
      g.fillStyle = LANE_COLOR[n.lane]
      g.fill()
      g.lineWidth = 5
      g.strokeStyle = '#ffffff'
      g.stroke()

      g.font = '50px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(LANE_ICON[n.lane], x, y + 3)
      g.restore()
    }

    // 5. 底部即時大廚判定與連擊條（對齊前排 1～8 位動物大廚順序）
    const players = this.ctx.players
    const n = Math.max(1, players.length)
    const padX = 28
    const gap = 10
    const cardW = Math.min(280, (SCR_W - padX * 2 - gap * (n - 1)) / n)
    const totalW = cardW * n + gap * (n - 1)
    const startX = (SCR_W - totalW) / 2
    const stripY = 594
    const stripH = 108

    players.forEach((pl, i) => {
      const st = this.logic.players.get(pl.id)!
      const x = startX + i * (cardW + gap)
      draw.roundRect(g, x, stripY, cardW, stripH, 16, 'rgba(15, 23, 42, 0.78)', pl.hex, 3.5)

      const compact = cardW < 180
      draw.text(g, pl.name, x + cardW / 2, stripY + 24, compact ? 20 : 24, '#ffffff', 'center', 800, cardW - 14)
      draw.text(g, `${st.score} 分`, x + cardW / 2, stripY + 52, compact ? 20 : 23, '#fde047')

      // 最近判定回饋（Perfect / Great / Good / Miss / 連擊中斷）或連擊火光
      if (st.last && song - st.last.at < 750) {
        const fade = 1 - (song - st.last.at) / 750
        const label = st.last.judgment === 'break' ? '中斷' : JUDGMENT_LABEL[st.last.judgment]
        const col = J_COLOR[st.last.judgment]
        g.save()
        g.globalAlpha = Math.max(0.2, fade)
        draw.text(g, label, x + cardW / 2, stripY + 84, compact ? 22 : 26, col)
        g.restore()
      } else if (st.combo >= 2) {
        const fire = st.combo >= this.logic.comboAt ? ' 🔥' : ''
        draw.text(g, `${st.combo} 連擊${fire}`, x + cardW / 2, stripY + 84, compact ? 18 : 21, st.combo >= this.logic.comboAt ? '#fb923c' : '#cbd5e1')
      } else {
        draw.text(g, '準備中', x + cardW / 2, stripY + 84, compact ? 16 : 18, 'rgba(255,255,255,0.45)')
      }
    })

    // 6. 預備倒數／收尾上菜大字疊加於軌道中央
    if (!this.started) {
      draw.roundRect(g, SCR_W / 2 - 230, SCR_HW_TOP + SCR_HW_ROW * 1.5 - 58, 460, 116, 28, 'rgba(15,23,42,0.82)', '#facc15', 4)
      draw.text(g, '🍳 跟著節拍切・攪・翻！', SCR_W / 2, SCR_HW_TOP + SCR_HW_ROW * 1.5, 36, '#fde047')
    } else if (song < LEAD_MS) {
      const activeBeatMs = this.ctx.music ? 60000 / this.ctx.music.bpm : BEAT_MS
      const count = Math.ceil((LEAD_MS - song) / activeBeatMs)
      draw.roundRect(g, SCR_W / 2 - 120, SCR_HW_TOP + SCR_HW_ROW * 1.5 - 88, 240, 176, 40, 'rgba(15,23,42,0.82)', '#facc15', 5)
      draw.text(g, `${count}`, SCR_W / 2, SCR_HW_TOP + SCR_HW_ROW * 1.5 - 6, 118, '#fde047')
    } else if (song > this.logic.lastNoteMs + 300) {
      draw.roundRect(g, SCR_W / 2 - 260, SCR_HW_TOP + SCR_HW_ROW * 1.5 - 66, 520, 132, 32, 'rgba(15,23,42,0.86)', '#facc15', 5)
      draw.text(g, '🍽️ 上菜囉！', SCR_W / 2, SCR_HW_TOP + SCR_HW_ROW * 1.5, 68, '#fde047')
    }

    this.kitchen.stage.screenTex.needsUpdate = true
  }

  /** 透明 2D HUD（避開上方工具列 y >= 86 + 底部即時排名條 + 賽後頒獎台 HUD） */
  private renderHud(_song: number) {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.getRankItems()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '節奏廚房頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 1. 頂部時間條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 2. 左上膠囊（y = 86 避開主持人工具列）
    draw.roundRect(g, 32, 86, 320, 56, 28, 'rgba(15, 23, 42, 0.76)', '#f59e0b', 3)
    draw.text(g, `👩‍🍳 節奏廚房  BPM ${Math.round(this.ctx.music?.bpm??BPM)}`, 192, 115, 25, '#fde68a')

    // 3. 右上連擊／領先膠囊（y = 86 避開主持人工具列）
    let bestCombo = 0
    this.logic.players.forEach((st) => {
      if (st.combo > bestCombo) bestCombo = st.combo
    })
    const rightText = bestCombo >= 2 ? `🔥 最高連擊 ${bestCombo}` : '🔪 切  🥄 攪  🍳 翻'
    draw.roundRect(g, width - 352, 86, 320, 56, 28, 'rgba(15, 23, 42, 0.76)', '#38bdf8', 3)
    draw.text(g, rightText, width - 192, 115, 24, '#ffffff')

    // 4. 底部即時排名膠囊條（2～8 人緊湊不重疊）
    const hudRanks: three.RankItem[] = ranks.map((r) => {
      const st = this.logic.players.get(r.id)
      return {
        ...r,
        stat: st && st.combo >= 2 ? `${r.score}分 🔥${st.combo}` : `${r.score} 分`,
      }
    })
    three.drawHudRankBar(g, this.ctx.players, hudRanks, width, height)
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
    this.kitchen?.dispose()
    this.kitchen?.stage.screenTex.dispose()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '019-kitchen-rhythm',
  thumbnail: '🍳',
  instructions: ({ comboAt }) => [
    '紅鍵切菜，藍鍵攪拌，綠鍵翻鍋。',
    '食材滑到左邊白圈時，按對應的鍵。',
    '越準分數越高，依序得 300、200 或 100 分。',
    comboAt ? `連續按對，第 ${comboAt + 1} 拍起多 10%。亂按會斷連擊。` : '連續按對有加分，亂按會斷連擊。',
  ],
  controller: {
    type: 'rhythm',
    lanes: 3,
    buttons: [
      { id: '0', label: '🔪 切' },
      { id: '1', label: '🥄 攪' },
      { id: '2', label: '🍳 翻' },
    ],
  },
  scoring: { unit: '分' },
  create: (ctx) => new KitchenRhythm(ctx),
})
