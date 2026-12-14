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
import { COMBO_BONUS_AT, ConductorLogic, PERFECT_MS, type Grade } from './logic'
import { buildConductorSchedule, type ConductorBeat, type ConductorPiece } from './music'
import { buildConcertHall, type ConcertHallRefs } from './scene3d'

const PODIUM_SEC = 5.5
const INSTRUMENTS = ['🎻', '🎺', '🥁', '🎷', '🎹', '🎸', '🪗', '🪕']
const GRADE_TEXT: Record<Grade, string> = { perfect: '完美！', good: '好！', ok: '普通', miss: '亂揮…' }
const GRADE_COLOR: Record<Grade, string> = { perfect: '#ffd43b', good: '#69db7c', ok: '#74c0fc', miss: '#ff8787' }
const GRADE_HEX: Record<Grade, number> = { perfect: 0xffd43b, good: 0x69db7c, ok: 0x74c0fc, miss: 0xff5252 }

class Conductor implements MiniGame {
  private logic!: ConductorLogic
  private engine!: three.PartyThreeEngine
  private hall!: ConcertHallRefs
  private particles!: three.ParticleSystem
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0

  private nextBeat = 0 // 下一個要播放節拍音的拍點
  private lastBeatAt = -9 // 最近一拍的遊戲時間
  private lastBeatIdx = -1
  private originMs = 0
  private feedbackSeq = 0

  private piece!: ConductorPiece
  private timeline: ConductorBeat[] = []

  // 演出狀態
  private harmony = 0.5 // 樂團和諧度 0 ~ 1
  private animHoldUntil = new Map<string, number>()
  private lampFlashUntil = new Map<string, number>()
  private swingCount = new Map<string, number>()
  private podiumStartAt: number | null = null
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    const ids = this.ctx.players.map((p) => p.id)
    const schedule = buildConductorSchedule(this.ctx.duration, this.ctx.roundId, this.ctx.options?.musicTrack)
    this.piece = schedule.piece
    // 若選用新歌 MP3（ctx.music.track.file 非空），改以該 MP3 的實測拍點建立有強拍與快拍變化的指揮時間軸！
    if (this.ctx.music?.track.file) {
      const mp3 = this.ctx.music.track
      const rawBeats = this.ctx.music.beats.filter(t => t >= 1 && t <= this.ctx.duration - 0.35)
      const tl: ConductorBeat[] = []
      const bpm = Math.round(mp3.bpm)
      for (let i = 0; i < rawBeats.length; i++) {
        const bar = Math.floor(i / 4)
        const beatInBar = i % 4
        // 交替加入留白呼吸拍與雙連快拍，讓 MP3 指揮也有豐富拍點變化
        if (bar % 4 === 3 && beatInBar === 3) continue
        tl.push({
          t: rawBeats[i],
          strong: beatInBar === 0,
          beatInBar,
          beatsPerBar: 4,
          style: beatInBar === 0 ? 'strong' : beatInBar === 2 && bar % 2 === 1 ? 'accent' : 'normal',
          bpm,
          label: String(beatInBar + 1),
          section: '實曲指揮',
        })
        if (bar >= 1 && bar % 2 === 1 && beatInBar === 2 && rawBeats[i + 1] !== undefined) {
          tl.push({
            t: Math.round(((rawBeats[i] + rawBeats[i + 1]) / 2) * 1000) / 1000,
            strong: false,
            beatInBar: 2,
            beatsPerBar: 4,
            style: 'sub',
            bpm,
            label: '⚡',
            section: '雙連快揮',
          })
        }
      }
      this.piece = { ...this.piece, title: mp3.id, subtitle: '4/4 實曲指揮', beatsPerBar: 4 }
      this.timeline = tl
      this.logic = new ConductorLogic(ids, this.ctx.duration, tl.map(b => b.t), this.ctx.options?.comboAt)
    } else {
      this.timeline = schedule.timeline
      this.logic = new ConductorLogic(ids, this.ctx.duration, schedule.beats, this.ctx.options?.comboAt)
    }

    // 1. 建立 Three.js 金色音樂廳 3D 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x1a0710,
      skyBottom: 0x3b1219,
      fogColor: 0x260b12,
      fogNear: 38,
      fogFar: 115,
      fov: 44,
    })
    this.engine.sun.color.setHex(0xffe8b6)
    this.engine.sun.intensity = 1.25

    // 2. 建立金色交響音樂廳舞台（含大螢幕、交響樂團、木質譜架、指揮棒與頒獎台）
    this.hall = buildConcertHall(this.engine.scene, this.ctx.players, this.ctx.random)

    // 3. 3D 粒子系統（星光火花、頒獎彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始預覽鏡頭（高處斜側俯瞰音樂廳）
    const { z: baseZ } = this.getStageCameraTarget()
    this.camPos.set(8.5, 9.2, baseZ + 5.2)
    this.camLook.set(0, 4.2, -1.8)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 初始先繪製一次大螢幕與 HUD
    this.renderScreen()
    this.engine.render()
    this.renderHud()

    // 倒數預覽運鏡與角色呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.hall.update(dt, this.preTime, this.harmony)
      this.hall.stage.chars.forEach((ch) => ch.update(dt))
      this.updateIntroCamera(dt)
      this.renderScreen()
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  private beatColor(beat: ConductorBeat) {
    if (beat.style === 'strong') return '#f59e0b'
    if (beat.style === 'sub') return '#e879f9'
    if (beat.style === 'accent') return '#fb7185'
    return '#38bdf8'
  }

  private currentMeta() {
    const idx = Math.max(0, Math.min(this.timeline.length - 1, this.lastBeatIdx >= 0 ? this.lastBeatIdx : 0))
    const cur = this.timeline[idx]
    return {
      bpm: cur?.bpm ?? this.piece.tempos[0].startBpm,
      section: cur?.section ?? this.piece.subtitle,
    }
  }

  start() {
    this.started = true
    this.originMs = this.ctx.now()
    if (!this.ctx.music) this.ctx.audio.setRhythmTrack?.(this.timeline.map(beat => ({
      t: beat.t * 1000, freq: beat.style === 'strong' ? 660 : beat.style === 'sub' ? 1174 : 880, dur: .075, type: 'triangle', vol: .14,
    })))
    const meterName = this.piece.beatsPerBar === 3 ? '三拍圓舞' : this.piece.beatsPerBar === 2 ? '二拍進行' : '四拍節奏'
    this.ctx.sendToPlayers({
      prompt: `${this.piece.title}・${meterName}（⚡ 為快揮）`,
      locked: false,
      score: '0 分',
      phoneVisual: {
        kind: 'rhythm',
        title: `${this.piece.title}・音符到線時揮動或點擊`,
        originMs: this.originMs,
        lanes: 1,
        laneLabels: [{ label: '♪', color: this.piece.color }],
        hitWindowMs: PERFECT_MS,
        notes: this.timeline.map(beat => ({
          t: beat.t * 1000, lane: 0, label: beat.label, color: this.beatColor(beat),
        })),
      },
    })
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || input.inputType !== 'swing') return
    if (this.podiumStartAt !== null) return
    const inputAt = Math.max(0, (this.ctx.inputTime(input) - this.originMs) / 1000)
    const hit = this.logic.swing(input.playerId, inputAt, this.now)
    if (!hit) return

    // 更新樂團和諧度
    const delta = hit.grade === 'perfect' ? 0.1 : hit.grade === 'good' ? 0.06 : hit.grade === 'ok' ? 0.025 : -0.12
    this.harmony = Math.max(0, Math.min(1, this.harmony + delta))

    // 3D 指揮棒揮舞 + 角色動畫 + 譜架燈色 + 粒子
    const count = (this.swingCount.get(input.playerId) ?? 0) + 1
    this.swingCount.set(input.playerId, count)
    const side = count % 2 === 0 ? 1 : -1
    this.hall.triggerSwing(input.playerId, hit.grade, side)

    const ch = this.hall.stage.chars.get(input.playerId)
    const lamp = this.hall.stage.deskLights.get(input.playerId)
    if (ch) {
      if (hit.grade === 'miss') {
        ch.setAnimation('hit', 1.4)
        this.animHoldUntil.set(input.playerId, this.now + 0.42)
        this.hall.triggerMissShake()
      } else {
        ch.setAnimation(hit.grade === 'perfect' ? 'jump' : 'swing', hit.grade === 'perfect' ? 1.5 : 1.7)
        this.animHoldUntil.set(input.playerId, this.now + 0.38)
        const pos = ch.root.position
        this.particles.spawnSparks(pos.x + 0.35, pos.y + 2.0, pos.z + 0.3, GRADE_HEX[hit.grade], hit.grade === 'perfect' ? 10 : 5)
      }
    }
    if (lamp) {
      lamp.emissive.setHex(GRADE_HEX[hit.grade])
      lamp.emissiveIntensity = hit.grade === 'miss' ? 1.5 : 1.35
      this.lampFlashUntil.set(input.playerId, this.now + 0.35)
    }

    // 手機即時零節流回饋（明確提示完美/好/普通/太早/太晚與最新分數）
    const m = this.logic.musicians.get(input.playerId)!
    const combo = hit.combo >= 2 ? `・連擊 ${hit.combo}` : ''
    const timingHint =
      hit.grade === 'miss'
        ? hit.offsetMs < -120
          ? '（太早）'
          : hit.offsetMs > 120
            ? '（太晚）'
            : ''
        : ''
    this.ctx.sendToPlayers(
      {
        score: `${m.score} 分${combo}`,
        feedback: { text: `${GRADE_TEXT[hit.grade]}${timingHint}${hit.points ? ` +${hit.points}` : ''}`,
          color: GRADE_COLOR[hit.grade], kind: hit.grade === 'ok' ? 'good' : hit.grade, lane: 0, seq: ++this.feedbackSeq },
      },
      [input.playerId],
    )
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.started && this.podiumStartAt === null) {
      const beats = this.logic.beats
      while (this.nextBeat < beats.length && beats[this.nextBeat] <= now) {
        const beatMeta = this.timeline[this.nextBeat]
        const accent = beatMeta ? beatMeta.strong : this.nextBeat % 4 === 0
        this.lastBeatAt = beats[this.nextBeat]
        this.lastBeatIdx = this.nextBeat
        this.hall.pulseBeat(accent)
        this.nextBeat++
      }
      this.logic.resolve(now)

      if (this.logic.isOver(now)) {
        this.enterPodium(now)
      }
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.hall.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.hall.stage.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else {
      // 角色動作自然切回 idle、譜架燈回復玩家代表色
      this.ctx.players.forEach((p) => {
        const ch = this.hall.stage.chars.get(p.id)
        if (ch) {
          const hold = this.animHoldUntil.get(p.id) ?? -1
          if (now >= hold && ch.currentAnim !== 'idle') {
            const m = this.logic.musicians.get(p.id)
            const speed = m && m.combo >= COMBO_BONUS_AT ? 1.45 : 1
            ch.setAnimation('idle', speed)
          }
          ch.update(safeDt)
        }
        const lamp = this.hall.stage.deskLights.get(p.id)
        if (lamp) {
          const until = this.lampFlashUntil.get(p.id) ?? -1
          if (now >= until) {
            lamp.emissive.set(p.hex)
            lamp.emissiveIntensity = 0.45
          }
        }
      })

      this.hall.update(safeDt, now, this.harmony)
      this.particles.update(safeDt)
      if (this.started) {
        this.updateStageCamera(safeDt)
      }
      this.renderScreen()
    }

    this.engine.render()
    this.renderHud()
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.setRhythmTrack?.([])
    if (!this.ctx.music) this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 演奏會圓滿落幕！頒獎典禮！', locked: true })

    const ranks = this.currentRanks()
    this.hall.podium.placeCharacters(ranks, this.hall.stage.chars, this.particles)
    // 隱藏揮棒星光弧線，保留角色拿著金色指揮棒慶祝
    this.hall.batons.forEach((rig) => {
      rig.arcAlpha = 0
      rig.arcMat.opacity = 0
    })
  }

  private getStageCameraTarget() {
    const n = this.ctx.players.length
    const z = 15.2 + Math.max(0, (n - 4) * 0.55)
    const y = 5.4 + Math.max(0, (n - 4) * 0.15)
    return { y, z }
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    const { y: baseY, z: baseZ } = this.getStageCameraTarget()
    const startPos = new THREE.Vector3(8.5, 9.2, baseZ + 5.2)
    const readyPos = new THREE.Vector3(0, baseY, baseZ)
    const startLook = new THREE.Vector3(0, 4.4, -1.8)
    const readyLook = new THREE.Vector3(0, 3.85, -1.8)

    this.camPos.lerpVectors(startPos, readyPos, ease)
    this.camLook.lerpVectors(startLook, readyLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 7 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updateStageCamera(dt: number) {
    const { y: baseY, z: baseZ } = this.getStageCameraTarget()
    const swayX = Math.sin(this.now * 0.65) * 0.45
    const swayY = Math.cos(this.now * 0.9) * 0.12
    const desiredPos = new THREE.Vector3(swayX, baseY + swayY, baseZ)
    const desiredLook = new THREE.Vector3(0, 3.85, -1.8)
    const k = Math.min(1, dt * 5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  /** 繪製 1280×720 巨型 3D LED 節拍指揮譜面大螢幕 */
  private renderScreen() {
    const g = this.hall.stage.screenCtx
    if (!g) return
    const W = 1280
    const H = 720

    // 背景深酒紅夜空漸層
    const bg = g.createLinearGradient(0, 0, 0, H)
    bg.addColorStop(0, '#1e1136')
    bg.addColorStop(0.55, '#2b133d')
    bg.addColorStop(1, '#1a0a24')
    g.fillStyle = bg
    g.fillRect(0, 0, W, H)

    // 淡金色五線譜軌道背景
    const staffCenterY = 330
    g.strokeStyle = 'rgba(255, 212, 59, 0.22)'
    g.lineWidth = 2.5
    for (let i = -2; i <= 2; i++) {
      const sy = staffCenterY + i * 26
      g.beginPath()
      g.moveTo(40, sy)
      g.lineTo(W - 40, sy)
      g.stroke()
    }

    // 頂部狀態條：動態拍號指示燈（2/3/4 拍）+ 即時 BPM + 樂段曲名 + 樂團和諧度
    const metaNow = this.currentMeta()
    const bpb = this.piece.beatsPerBar
    draw.roundRect(g, 36, 22, 420, 68, 22, 'rgba(15, 23, 42, 0.68)', 'rgba(250, 204, 21, 0.55)', 3)
    const curBeatMod = this.timeline[this.lastBeatIdx]?.beatInBar ?? -1
    const stepX = bpb === 2 ? 78 : bpb === 3 ? 64 : 52
    for (let b = 0; b < bpb; b++) {
      const bx = 80 + b * stepX
      const by = 56
      const active = b === curBeatMod
      const isStrong = b === 0
      g.beginPath()
      g.arc(bx, by, isStrong ? 17 : 13, 0, Math.PI * 2)
      g.fillStyle = active ? (isStrong ? '#ffd43b' : '#fff3bf') : 'rgba(255,255,255,0.16)'
      g.fill()
      if (isStrong) {
        g.lineWidth = 3
        g.strokeStyle = '#ffd43b'
        g.stroke()
      }
      draw.text(g, `${b + 1}`, bx, by + 1, 18, active ? '#1e1136' : 'rgba(255,255,255,0.65)')
    }
    draw.text(g, `♩ = ${metaNow.bpm}`, 368, 56, 30, this.piece.color)
    draw.roundRect(g, W / 2 - 205, 20, 410, 72, 24, 'rgba(15, 23, 42, 0.72)', this.piece.color, 3)
    draw.text(g, this.piece.title, W / 2, 45, 23, this.piece.color)
    draw.text(g, `${bpb}/4 拍 · ${metaNow.section}`, W / 2, 74, 17, '#fff8ea')

    // 右上樂團和諧度條
    draw.roundRect(g, W - 456, 22, 420, 68, 22, 'rgba(15, 23, 42, 0.68)', 'rgba(250, 204, 21, 0.55)', 3)
    const pct = Math.round(this.harmony * 100)
    draw.text(g, `和諧度 ${pct}%`, W - 436, 56, 24, '#ffffff', 'left')
    const barX = W - 270
    const barY = 44
    const barW = 212
    draw.roundRect(g, barX, barY, barW, 24, 12, 'rgba(255,255,255,0.15)')
    const fillColor = this.harmony >= 0.75 ? '#ffd43b' : this.harmony >= 0.45 ? '#69db7c' : '#ff8787'
    if (this.harmony > 0.02) {
      draw.roundRect(g, barX, barY, Math.max(24, barW * this.harmony), 24, 12, fillColor)
    }

    // ── 高對比「單向節拍軌道＋精準金色垂直判定線」──
    // 左側獨立指揮棒區（不擋拍點軌道），右側為由右往左滾動的清晰拍點軌道
    const cy = staffCenterY
    const trackX = 240
    const trackRight = W - 44
    const judgeX = 360
    const trackSpan = trackRight - judgeX
    const lookaheadSec = 2.2
    const targetR = 34
    const beats = this.logic.beats

    const since = this.now - this.lastBeatAt
    const flash = since >= 0 && since < 0.24 ? 1 - since / 0.24 : 0
    const count = (this.timeline[this.lastBeatIdx]?.beatInBar ?? -1) + 1

    // 1. 左側指揮棒與當前拍數卡（乾淨獨立，絕不跟音符重疊）
    draw.roundRect(g, 36, cy - 110, 180, 220, 26, 'rgba(15, 23, 42, 0.82)', 'rgba(250, 204, 21, 0.55)', 3)
    const beatPhase = this.lastBeatIdx >= 0 ? Math.min(1, Math.max(0, since / 0.35)) : 0
    const side = this.lastBeatIdx % 2 === 0 ? 1 : -1
    const ang = -Math.PI / 2 + side * (0.65 - 0.65 * beatPhase)
    g.save()
    g.translate(126, cy + 28)
    g.rotate(ang + Math.PI / 2)
    g.fillStyle = '#fff9db'
    g.fillRect(-3.5, -86, 7, 86)
    g.fillStyle = '#b45309'
    g.fillRect(-6, -22, 12, 22)
    g.restore()
    draw.text(g, count ? `第 ${count} 拍` : '準備', 126, cy + 78, 28, flash > 0.2 ? '#ffd43b' : '#ffffff')

    // 2. 右側高對比節拍軌道底框
    draw.roundRect(g, trackX, cy - 110, trackRight - trackX, 220, 28, 'rgba(15, 23, 42, 0.86)', 'rgba(250, 204, 21, 0.6)', 3.5)

    // 軌道中央水平導引線
    g.strokeStyle = 'rgba(255, 255, 255, 0.22)'
    g.lineWidth = 4
    g.beginPath()
    g.moveTo(trackX + 24, cy)
    g.lineTo(trackRight - 24, cy)
    g.stroke()

    // 檢查當下是否有音符正踩在可揮區間內（±0.14s）
    let nearBeat: ConductorBeat | null = null
    for (let i = Math.max(0, this.nextBeat - 1); i < beats.length; i++) {
      const until = beats[i] - this.now
      if (until > 0.14) break
      if (Math.abs(until) <= 0.14) {
        nearBeat = this.timeline[i] ?? null
        break
      }
    }

    // 3. 精準判定區間帶＋金色垂直判定線（讓所有玩家一眼鎖定唯一揮棒點）
    const perfectHalfPx = (0.12 / lookaheadSec) * trackSpan
    g.fillStyle = nearBeat ? 'rgba(250, 204, 21, 0.28)' : 'rgba(250, 204, 21, 0.12)'
    g.fillRect(judgeX - perfectHalfPx, cy - 104, perfectHalfPx * 2, 208)

    g.save()
    g.strokeStyle = nearBeat ? '#fef08a' : '#facc15'
    g.lineWidth = nearBeat ? 7 : 5
    g.beginPath()
    g.moveTo(judgeX, cy - 104)
    g.lineTo(judgeX, cy + 104)
    g.stroke()

    // 精準小圓目標框（大小剛好等於音符，球心套進圓框＝拍點到了！）
    g.beginPath()
    g.arc(judgeX, cy, nearBeat ? targetR + 5 : targetR, 0, Math.PI * 2)
    g.fillStyle = nearBeat ? 'rgba(250, 204, 21, 0.34)' : 'rgba(15, 23, 42, 0.72)'
    g.fill()
    g.lineWidth = nearBeat ? 6 : 4.5
    g.strokeStyle = nearBeat ? '#ffffff' : '#ffd43b'
    g.stroke()
    g.restore()

    draw.text(g, nearBeat ? '⚡ 揮！ ⚡' : '▼ 揮！ ▼', judgeX, cy - 80, nearBeat ? 26 : 22, nearBeat ? '#fef08a' : '#fde047')

    // 4. 繪製由右往左滾向金色判定線的拍點音符
    for (let i = Math.max(0, this.nextBeat - 1); i < beats.length; i++) {
      const until = beats[i] - this.now
      if (until < -0.22) continue
      if (until > lookaheadSec) break
      const nx = judgeX + (until / lookaheadSec) * trackSpan
      if (nx < trackX + 24 || nx > trackRight - 20) continue
      const meta = this.timeline[i]
      const strong = meta ? meta.strong : i % 4 === 0
      const isSub = meta?.style === 'sub'
      const beatLabel = meta?.label ?? String((meta?.beatInBar ?? i % 4) + 1)
      const isNear = Math.abs(until) <= 0.12
      const r = strong ? 32 : isSub ? 22 : 26
      const noteColor = meta ? this.beatColor(meta) : strong ? '#f59e0b' : '#38bdf8'

      g.save()
      if (until < 0) g.globalAlpha = Math.max(0.15, 1 + until / 0.22)

      // 垂直細拍線，強化節拍間距、休止與加速感
      g.strokeStyle = strong ? 'rgba(255, 212, 59, 0.5)' : isSub ? 'rgba(232, 121, 249, 0.45)' : 'rgba(255, 255, 255, 0.16)'
      g.lineWidth = strong ? 3 : isSub ? 2 : 1.5
      g.beginPath()
      g.moveTo(nx, cy - 68)
      g.lineTo(nx, cy + 68)
      g.stroke()

      // 音符本體（快拍 ⚡ 繪製亮粉紫發光菱形，強拍為金色大圓，重音為珊瑚粉圓）
      if (isSub) {
        const d = isNear ? r + 5 : r + 2
        g.beginPath()
        g.moveTo(nx, cy - d)
        g.lineTo(nx + d, cy)
        g.lineTo(nx, cy + d)
        g.lineTo(nx - d, cy)
        g.closePath()
      } else {
        g.beginPath()
        g.arc(nx, cy, isNear ? r + 4 : r, 0, Math.PI * 2)
      }
      g.fillStyle = noteColor
      g.fill()
      g.lineWidth = isNear ? 5 : 3.5
      g.strokeStyle = isNear ? '#fef08a' : '#ffffff'
      g.stroke()

      draw.text(g, beatLabel, nx, cy + 1, strong ? 28 : isSub ? 20 : 22, '#ffffff')
      g.restore()
    }

    draw.text(g, `🎼 音符撞到金色「揮！」線時揮動手機！　連擊 ${COMBO_BONUS_AT} 以上每拍多 +1`, W / 2, cy + 148, 27, 'rgba(255,248,220,0.92)')

    // 底部每位樂手即時判定與連擊帶
    const n = this.ctx.players.length
    const padX = 36
    const gap = 12
    const cardW = Math.min(280, (W - padX * 2 - gap * Math.max(0, n - 1)) / Math.max(1, n))
    const totalW = cardW * n + gap * Math.max(0, n - 1)
    const startX = (W - totalW) / 2
    const cardY = 562
    const cardH = 128

    this.ctx.players.forEach((p, i) => {
      const m = this.logic.musicians.get(p.id)!
      const x = startX + i * (cardW + gap)
      const sinceHit = this.now - m.lastAt
      const highlight = m.last && sinceHit < 0.45 ? GRADE_COLOR[m.last.grade] : p.hex
      draw.roundRect(g, x, cardY, cardW, cardH, 20, 'rgba(15, 23, 42, 0.78)', highlight, 4)

      const compact = cardW < 190
      draw.text(g, `${INSTRUMENTS[i % INSTRUMENTS.length]} ${p.name.slice(0, compact ? 3 : 5)}`, x + cardW / 2, cardY + 28, compact ? 20 : 24, '#ffffff')
      draw.text(g, `${m.score} 分`, x + cardW / 2, cardY + 66, compact ? 26 : 30, '#ffd43b')
      const hot = m.combo >= COMBO_BONUS_AT
      const subText =
        m.last && sinceHit < 0.7
          ? GRADE_TEXT[m.last.grade]
          : `連擊 ${m.combo}${hot ? ' 🔥' : ''}`
      const subColor =
        m.last && sinceHit < 0.7
          ? GRADE_COLOR[m.last.grade]
          : hot
            ? '#ff922b'
            : 'rgba(255,255,255,0.78)'
      draw.text(g, subText, x + cardW / 2, cardY + 104, compact ? 20 : 22, subColor)
    })

    this.hall.stage.screenTex.needsUpdate = true
  }

  private currentRanks(): three.RankItem[] {
    const scores = this.logic.scores()
    const stats: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const m = this.logic.musicians.get(p.id)
      stats[p.id] = `${m?.score ?? 0} 分`
    })
    return three.rankByScores(this.ctx.players, scores, stats)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '金色交響音樂會頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 頂部倒數條
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

    // 左上與右上補充資訊膠囊（嚴格置於 y >= 86，避免重疊主持人工具列）
    const hudMeta = this.currentMeta()
    draw.roundRect(g, 36, 92, 410, 56, 28, 'rgba(15, 23, 42, 0.82)', this.piece.color, 3)
    draw.text(g, `${this.piece.title} · ♩=${hudMeta.bpm}`, 241, 121, 22, this.piece.color)

    const pct = Math.round(this.harmony * 100)
    const harmColor = this.harmony >= 0.75 ? '#facc15' : this.harmony >= 0.45 ? '#69db7c' : '#ff8787'
    draw.roundRect(g, width - 296, 92, 260, 56, 28, 'rgba(15, 23, 42, 0.78)', harmColor, 3)
    draw.text(g, `✨ 和諧度 ${pct}%`, width - 166, 121, 26, '#ffffff')

    // 底部即時排名條
    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 揮動是離散輸入；斷線的人之後的拍會被算成漏拍
  }

  getResult() {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {
    this.destroyed = true
    this.ctx.audio.stopBgm()
    this.hall?.dispose()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '034-conductor',
  thumbnail: '🎼',
  instructions: [
    '聽節拍器、看大螢幕的光圈，在拍點揮動手機（或點一下按鈕）',
    '越準分數越高：完美 3 分、好 2 分、普通 1 分，同一拍只算一次',
    `節奏會越來越快；亂揮或漏拍會中斷連擊，連擊 ${COMBO_BONUS_AT} 以上每拍多 1 分`,
  ],
  controller: { type: 'swing', swingDirection: 'any', safetyNotice: true, rhythmTap: true },
  scoring: { unit: '分' },
  create: (ctx) => new Conductor(ctx),
})
