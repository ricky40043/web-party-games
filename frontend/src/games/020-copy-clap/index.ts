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
import type { RhythmTone } from '@/sdk/rhythm-clock'
import { CopyClapLogic, makePattern, NOTE_COUNTS, patternLength, ROUNDS, type Judgement } from './logic'
import { buildCopyClapStage, type CopyClapStage } from './scene3d'

const INTRO = 0.9 // 每輪開頭「仔細聽」
const DEMO_TAIL = 0.6 // 示範最後一個音之後的停頓
const PLAY_SLACK = 2.5 // 玩家作答時間 = 節奏長度 + 這個
const RESULT = 1.8 // 每輪公布
const PODIUM_SEC = 5.5 // 賽後 3D 頒獎台演出時間

const LANE_FREQ = [880, 220]
const LANE_COLOR = ['#ff4d6d', '#3a86ff']
const LANE_HEX_NUM = [0xff4d6d, 0x3a86ff]
const LANE_NAME = ['高音', '低音']
const LANE_LABELS = LANE_NAME.map((label, i) => ({ label, color: LANE_COLOR[i] }))

type Phase = 'wait' | 'intro' | 'demo' | 'play' | 'result' | 'podium' | 'done'

interface AnimHold {
  until: number
  anim: three.CharacterAnim
  fallback: three.CharacterAnim
}

interface DeskFlash {
  color: THREE.Color
  intensity: number
}

function maxStreak(perNote: number[]): number {
  let best = 0
  let cur = 0
  for (const v of perNote) {
    if (v > 0) {
      cur += 1
      if (cur > best) best = cur
    } else {
      cur = 0
    }
  }
  return best
}

class CopyClap implements MiniGame {
  private logic!: CopyClapLogic
  private engine!: three.PartyThreeEngine
  private stage!: CopyClapStage
  private particles!: three.ParticleSystem
  private hud!: Canvas2D

  private now = 0
  private phase: Phase = 'wait'
  private feedbackSeq = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0

  // 節奏演出狀態
  private lit: [number, number] = [-9, -9] // 兩顆鼓亮到何時（遊戲秒）
  private lastTapAt = new Map<string, number>()
  private playerFlashAt = new Map<string, number>()
  private animHolds = new Map<string, AnimHold>()
  private deskFlashes = new Map<string, DeskFlash>()
  private playEnd: (() => void) | null = null
  private playStartAt = 0
  private playDuration = 1
  private demoNote = -1

  // 頒獎台與鏡頭狀態
  private podiumStartAt: number | null = null
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new CopyClapLogic(this.ctx.players.map((p) => p.id), this.ctx.options?.rounds ?? ROUNDS)

    // 1. 建立共用 Three.js 3D 引擎（歡樂派對音樂秀夜空漸層）
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x1e1b4b,
      skyBottom: 0x4c1d95,
      fogColor: 0x2e1065,
      fogNear: 55,
      fogFar: 175,
      fov: 45,
    })

    // 2. 建立專屬 3D 拍手音樂舞台 + 獨立 3D 頒獎台
    this.stage = buildCopyClapStage(this.ctx.players)
    this.engine.scene.add(this.stage.show.root)
    this.engine.scene.add(this.stage.podium.group)

    // 3. 3D 粒子系統（星光、彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 初始化搶答台燈光狀態
    this.ctx.players.forEach((p) => {
      this.deskFlashes.set(p.id, { color: new THREE.Color(p.hex), intensity: 0.45 })
    })

    // 5. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始相機位置
    const baseZ = 16.4 + Math.max(0, this.ctx.players.length - 4) * 0.45
    this.camPos.set(0, 6.4, baseZ + 1.2)
    this.camLook.set(0, 4.1, -1.5)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    this.renderScreen()
    this.engine.render()
    this.renderHud()

    // 倒數預覽期間啟動 3D 運鏡與動物呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.stage.update(dt, this.preTime, false)
      this.stage.show.chars.forEach((ch) => ch.update(dt))
      this.updatePreviewCamera(dt)
      this.renderScreen()
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    // 不啟動 BGM，避免蓋掉示範節奏的清脆拍手音
    this.beginRound()
  }

  private setPhase(p: Phase) {
    this.phase = p
  }

  private beginRound() {
    if (this.destroyed || this.phase === 'podium' || this.phase === 'done') return
    const r = this.logic.round + 1
    const pattern = makePattern(NOTE_COUNTS[r], this.ctx.random)
    this.logic.startRound(pattern)
    this.lastTapAt.clear()
    this.playerFlashAt.clear()
    this.demoNote = -1
    this.setPhase('intro')

    // 所有動物回復聆聽狀態，搶答台恢復專屬底色
    this.ctx.players.forEach((p) => {
      this.animHolds.delete(p.id)
      this.stage.show.chars.get(p.id)?.setAnimation('idle', 1)
      this.setDeskFlash(p.id, new THREE.Color(p.hex), 0.45)
    })

    const demoMs = (this.ctx.gameTime() + INTRO) * 1000
    const cueTones: RhythmTone[] = pattern.map(note => ({
      t: demoMs + note.t, freq: LANE_FREQ[note.lane], dur: .16,
      type: note.lane === 0 ? 'triangle' : 'square', vol: .16,
    }))
    if (this.ctx.music) this.ctx.music.setCues(cueTones)
    else this.ctx.audio.setRhythmTrack?.(cueTones)
    this.ctx.sendToPlayers({
      prompt: `第 ${r + 1} 輪：仔細聽…`, locked: true, feedback: null,
      phoneVisual: {
        kind: 'rhythm', title: '聽示範，記住左右和間隔', originMs: 0,
        lanes: 2, laneLabels: LANE_LABELS,
        notes: pattern.map(note => ({ t: demoMs + note.t, lane: note.lane })),
      },
    })
    this.ctx.after(INTRO, () => {
      if (!this.destroyed && this.phase === 'intro') this.setPhase('demo')
    })
    pattern.forEach((note, i) => {
      this.ctx.after(INTRO + note.t / 1000, () => {
        if (this.destroyed || this.phase !== 'demo') return
        this.demoNote = i
        this.lit[note.lane] = this.ctx.gameTime() + 0.24
        const lane = note.lane as 0 | 1
        this.stage.pulseBeat(lane, 1.0)
        this.particles.spawnSparks(lane === 0 ? -8.7 : 8.7, 4.9, -3.4, 0xfacc15, 7)
      })
    })
    this.ctx.after(INTRO + patternLength(pattern) / 1000 + DEMO_TAIL, () => {
      if (!this.destroyed && this.phase === 'demo') this.openPlay()
    })
  }

  private openPlay() {
    this.setPhase('play')
    this.logic.openInput()
    this.playStartAt = this.now
    this.playDuration = patternLength(this.logic.pattern) / 1000 + PLAY_SLACK
    this.ctx.sendToPlayers({
      prompt: `換你！第 ${this.logic.round + 1} 輪（左高音・右低音）`, locked: false,
      phoneVisual: { kind: 'rhythm', title: '照剛才的順序與間隔拍回去', originMs: 0, lanes: 2, laneLabels: LANE_LABELS, notes: [] },
    })
    this.ctx.audio.tick()
    this.playEnd = this.ctx.after(this.playDuration, () => this.closeRound())
  }

  private closeRound() {
    if (this.phase !== 'play') return
    this.playEnd?.()
    this.playEnd = null
    const res = this.logic.closeRound()
    this.setPhase('result')
    this.ctx.audio.success()

    let anyPerfectRound = false
    const totalNotes = this.logic.pattern.length

    this.ctx.players.forEach((p) => {
      const j = res.get(p.id)!
      this.ctx.sendToPlayers(
        { prompt: `本輪 +${j.points} 分（完美 ${j.perfect}）`, locked: true, score: `總分 ${this.logic.totals.get(p.id)}` },
        [p.id],
      )

      const ch = this.stage.show.chars.get(p.id)
      const pos = ch?.root.position
      const allCorrect = j.miss === 0 && j.extra === 0 && j.points > 0
      const poor = j.points === 0 || j.miss >= Math.ceil(totalNotes / 2)

      if (allCorrect) {
        anyPerfectRound = true
        ch?.setAnimation('victory', 1.15)
        this.animHolds.set(p.id, { until: this.now + RESULT, anim: 'victory', fallback: 'idle' })
        this.setDeskFlash(p.id, new THREE.Color(0x4ade80), 1.6)
        if (pos) {
          this.particles.spawnConfetti(pos.x, 2.6, pos.z, 26)
          this.particles.spawnSparks(pos.x, 2.2, pos.z + 0.4, 0xfacc15, 10)
        }
      } else if (poor) {
        ch?.setAnimation('hit', 1.1)
        this.animHolds.set(p.id, { until: this.now + 0.6, anim: 'hit', fallback: 'lose' })
        this.setDeskFlash(p.id, new THREE.Color(0xef4444), 1.4)
      } else {
        ch?.setAnimation('jump', 1.05)
        this.animHolds.set(p.id, { until: this.now + 0.9, anim: 'jump', fallback: 'idle' })
        this.setDeskFlash(p.id, new THREE.Color(0xfacc15), 1.2)
        if (pos) {
          this.particles.spawnSparks(pos.x, 2.0, pos.z + 0.4, 0x38bdf8, 8)
        }
      }
    })

    if (anyPerfectRound) {
      this.ctx.audio.score()
    }

    this.ctx.after(RESULT, () => {
      if (this.destroyed || this.phase === 'podium' || this.phase === 'done') return
      if (this.logic.finished) {
        this.enterPodium(this.now)
      } else {
        this.beginRound()
      }
    })
  }

  private enterPodium(now: number) {
    if (this.podiumStartAt !== null) return
    this.playEnd?.()
    this.playEnd = null
    this.podiumStartAt = now
    this.setPhase('podium')
    this.ctx.audio.stopBgm()
    this.ctx.music?.stop()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })

    const ranks = this.getRanks()
    this.stage.podium.placeCharacters(ranks, this.stage.show.chars, this.particles)
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'beat' || this.phase !== 'play') return
    const lane = Number(input.inputData?.lane)
    if (!this.logic.tap(input.playerId, lane, this.ctx.inputTime(input))) return
    this.ctx.sendToPlayers({ feedback: {
      text: `已拍・${LANE_NAME[lane]}`, color: LANE_COLOR[lane], kind: 'input', lane, seq: ++this.feedbackSeq,
    } }, [input.playerId])

    this.lastTapAt.set(input.playerId, this.now)
    this.playerFlashAt.set(input.playerId, this.now + 0.22)
    this.lit[lane] = Math.max(this.lit[lane], this.now + 0.16)

    // 玩家拍手清脆音效（僅在 play 階段，絕不影響示範）
    this.ctx.audio.beep(LANE_FREQ[lane], 0.08, lane === 0 ? 'triangle' : 'square', 0.05)

    // 3D 動物互動：高音 swing / 低音 jump + 星光粒子 + 搶答台閃光 + 音箱微彈
    const ch = this.stage.show.chars.get(input.playerId)
    const anim: three.CharacterAnim = lane === 0 ? 'swing' : 'jump'
    if (ch) {
      ch.setAnimation(anim, 1.35)
      this.animHolds.set(input.playerId, { until: this.now + 0.34, anim, fallback: 'idle' })
      const pos = ch.root.position
      this.particles.spawnSparks(pos.x, 1.85, pos.z + 0.45, LANE_HEX_NUM[lane], 7)
    }
    this.setDeskFlash(input.playerId, new THREE.Color(LANE_HEX_NUM[lane]), 1.55)
    this.stage.pulseBeat(lane as 0 | 1, 0.45)
  }

  private setDeskFlash(playerId: string, color: THREE.Color, intensity: number) {
    const entry = this.deskFlashes.get(playerId)
    if (entry) {
      entry.color.copy(color)
      entry.intensity = intensity
    } else {
      this.deskFlashes.set(playerId, { color: color.clone(), intensity })
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.phase === 'play' && this.logic.everyoneDone() && this.lastTapAt.size > 0) {
      // 大家都拍完了，最後一下之後再等一下（可能還有人在補拍）就收卷
      const last = Math.max(...[...this.lastTapAt.values()])
      if (now - last > 0.9) this.closeRound()
    }

    // 總時間到時收卷並進入 3.0 秒 3D 頒獎台
    if (this.started && now >= this.ctx.duration && this.podiumStartAt === null && this.phase !== 'done') {
      if (this.phase === 'play') this.closeRound()
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.stage.update(safeDt, now, true)
      this.stage.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.stage.show.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)

      if (elapsed >= PODIUM_SEC && this.phase !== 'done') {
        this.setPhase('done')
        this.ctx.end()
      }
    } else {
      // 更新動物動畫回復
      this.ctx.players.forEach((p) => {
        const ch = this.stage.show.chars.get(p.id)
        if (!ch) return
        const hold = this.animHolds.get(p.id)
        if (hold && now >= hold.until) {
          ch.setAnimation(hold.fallback, 1)
          this.animHolds.delete(p.id)
        }
        ch.update(safeDt)

        // 更新搶答台發光強度平滑回復
        const mat = this.stage.show.deskLights.get(p.id)
        const flash = this.deskFlashes.get(p.id)
        if (mat && flash) {
          flash.intensity = THREE.MathUtils.lerp(flash.intensity, 0.45, Math.min(1, safeDt * 5))
          mat.emissive.copy(flash.color)
          mat.emissiveIntensity = flash.intensity
        }
      })

      const excited = this.phase === 'demo' || this.phase === 'play' || this.phase === 'result'
      this.stage.update(safeDt, now, excited)
      this.updateStageCamera(safeDt, now)
      this.particles.update(safeDt)
    }

    this.renderScreen()
    this.engine.render()
    this.renderHud()
  }

  private updatePreviewCamera(dt: number) {
    const baseZ = 16.4 + Math.max(0, this.ctx.players.length - 4) * 0.45
    const targetPos = new THREE.Vector3(
      Math.sin(this.preTime * 0.55) * 2.1,
      6.3 + Math.sin(this.preTime * 0.85) * 0.25,
      baseZ + 0.8,
    )
    const targetLook = new THREE.Vector3(0, 4.1, -1.5)
    const k = Math.min(1, dt * 4)
    this.camPos.lerp(targetPos, k)
    this.camLook.lerp(targetLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private updateStageCamera(dt: number, now: number) {
    const n = this.ctx.players.length
    const baseZ = 16.0 + Math.max(0, n - 4) * 0.45
    let z = baseZ
    let y = 6.1
    let lookY = 4.1

    if (this.phase === 'intro' || this.phase === 'demo') {
      z = baseZ - 1.15
      y = 5.95
      lookY = 4.55
    } else if (this.phase === 'play') {
      z = baseZ + 0.45
      y = 6.25
      lookY = 3.95
    } else if (this.phase === 'result') {
      z = baseZ - 0.25
      y = 5.65
      lookY = 3.8
    }

    const swayX = Math.sin(now * 0.45) * 0.55
    const desiredPos = new THREE.Vector3(swayX, y, z)
    const desiredLook = new THREE.Vector3(0, lookY, -1.6)
    const k = Math.min(1, dt * 4.5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private getRanks(): three.RankItem[] {
    return three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
  }

  /** 高清晰 3D LED 大螢幕（1280×720 CanvasTexture） */
  private renderScreen() {
    const g = this.stage.show.screenCtx
    if (!g) return
    const W = 1280
    const H = 720

    // 背景深紫派對漸層
    const bg = g.createLinearGradient(0, 0, 0, H)
    bg.addColorStop(0, '#1e1b4b')
    bg.addColorStop(0.55, '#312e81')
    bg.addColorStop(1, '#1e1650')
    g.fillStyle = bg
    g.fillRect(0, 0, W, H)

    // 柔和霓虹光暈點綴
    g.save()
    g.globalAlpha = 0.16
    g.fillStyle = '#ff4d6d'
    g.beginPath()
    g.arc(210, 140, 220, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#3a86ff'
    g.beginPath()
    g.arc(W - 210, 140, 220, 0, Math.PI * 2)
    g.fill()
    g.restore()

    const round = Math.max(0, this.logic.round) + 1
    const noteCount = this.logic.pattern.length || NOTE_COUNTS[0]

    // 頂部標題膠囊
    let headerText = '👏 跟我拍拍 — 派對節奏秀'
    let headerStroke = '#facc15'
    if (this.phase === 'intro' || this.phase === 'demo') {
      headerText = `👀 先聽示範 ・ 第 ${round} / ${this.logic.rounds} 輪（${noteCount} 下）`
      headerStroke = '#facc15'
    } else if (this.phase === 'play') {
      headerText = `👏 換你拍！第 ${round} / ${this.logic.rounds} 輪（共 ${noteCount} 下）`
      headerStroke = '#4ade80'
    } else if (this.phase === 'result') {
      headerText = `✨ 第 ${round} / ${this.logic.rounds} 輪 判定結果！`
      headerStroke = '#38bdf8'
    } else if (this.phase === 'podium' || this.phase === 'done') {
      headerText = '🏆 派對節奏大師誕生！ 🏆'
      headerStroke = '#facc15'
    }

    draw.roundRect(g, 190, 18, W - 380, 74, 37, 'rgba(15, 23, 42, 0.82)', headerStroke, 4)
    draw.text(g, headerText, W / 2, 56, 36, '#ffffff')

    if (this.phase === 'wait' || this.phase === 'intro' || this.phase === 'demo') {
      this.drawDemoScreen(g, W, H)
    } else if (this.phase === 'play') {
      this.drawPlayScreen(g, W, H)
    } else if (this.phase === 'result') {
      this.drawResultScreen(g, W, H)
    } else {
      // 頒獎台階段的大螢幕背景
      draw.text(g, '🎉 感謝所有拍手高手！ 🎉', W / 2, H / 2 - 20, 56, '#fde047')
      draw.text(g, '請看 3D 頒獎典禮！', W / 2, H / 2 + 60, 36, '#e2e8f0')
    }

    this.stage.show.screenTex.needsUpdate = true
  }

  /** 示範／待機畫面：大雙鼓 + 逐拍亮起發光圓珠 */
  private drawDemoScreen(g: CanvasRenderingContext2D, W: number, _H: number) {
    const drumY = 278
    ;[0, 1].forEach((lane) => {
      const x = lane === 0 ? 410 : W - 410
      const on = this.now < this.lit[lane]
      const r = on ? 124 : 108

      if (on) {
        g.beginPath()
        g.arc(x, drumY, r + 28, 0, Math.PI * 2)
        g.fillStyle = 'rgba(250, 204, 21, 0.35)'
        g.fill()
        g.beginPath()
        g.arc(x, drumY, r + 14, 0, Math.PI * 2)
        g.fillStyle = 'rgba(255, 255, 255, 0.45)'
        g.fill()
      }

      g.beginPath()
      g.arc(x, drumY, r, 0, Math.PI * 2)
      g.fillStyle = on ? '#fff3b0' : LANE_COLOR[lane]
      g.fill()
      g.lineWidth = 10
      g.strokeStyle = on ? '#facc15' : '#ffffff'
      g.stroke()

      g.beginPath()
      g.arc(x, drumY, r * 0.72, 0, Math.PI * 2)
      g.lineWidth = 4
      g.strokeStyle = 'rgba(15, 23, 42, 0.3)'
      g.stroke()

      draw.text(g, lane === 0 ? '🔔' : '🥁', x, drumY - 6, 74)
      draw.roundRect(g, x - 115, drumY + 126, 230, 44, 22, 'rgba(15, 23, 42, 0.78)', LANE_COLOR[lane], 3)
      draw.text(g, `${LANE_NAME[lane]}（${lane === 0 ? '左' : '右'}）`, x, drumY + 149, 26, '#ffffff')
    })

    // 下方逐拍發光圓珠軌道
    if (this.phase === 'demo' || this.phase === 'intro') {
      this.drawPatternTrack(g, W / 2, 560, 1020, 130, this.phase === 'demo')
    } else {
      draw.roundRect(g, 190, 505, W - 380, 118, 28, 'rgba(15, 23, 42, 0.65)', 'rgba(255,255,255,0.25)', 3)
      draw.text(g, '👂 先聽示範節奏，輪到你時照著拍！', W / 2, 548, 32, '#fde047')
      draw.text(g, '同軌越準越高分（3 / 2 / 1 分）・多拍會扣分喔！', W / 2, 594, 24, '#cbd5e1')
    }
  }

  /** 逐拍發光拍點圓珠軌道（高音上排 / 低音下排） */
  private drawPatternTrack(
    g: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    width: number,
    height: number,
    progressive: boolean,
  ) {
    const p = this.logic.pattern
    const left = cx - width / 2
    const top = cy - height / 2
    draw.roundRect(g, left, top, width, height, 28, 'rgba(15, 23, 42, 0.74)', 'rgba(255,255,255,0.25)', 3)

    // 左側軌道標籤
    const padL = 110
    const padR = 54
    const innerW = width - padL - padR
    const yHi = cy - height * 0.22
    const yLo = cy + height * 0.22

    draw.text(g, '🔔 高', left + 56, yHi, 22, '#ff8fa3')
    draw.text(g, '🥁 低', left + 56, yLo, 22, '#7dd3fc')

    // 兩條軌道導引線
    g.strokeStyle = 'rgba(255,255,255,0.16)'
    g.lineWidth = 4
    g.beginPath()
    g.moveTo(left + padL, yHi)
    g.lineTo(left + width - padR, yHi)
    g.moveTo(left + padL, yLo)
    g.lineTo(left + width - padR, yLo)
    g.stroke()

    if (!p.length) return
    const len = Math.max(1, patternLength(p))

    p.forEach((note, i) => {
      const ratio = p.length === 1 ? 0.5 : note.t / len
      const x = left + padL + ratio * innerW
      const y = note.lane === 0 ? yHi : yLo
      const shown = !progressive || i <= this.demoNote
      const isCurrent = progressive && i === this.demoNote

      if (isCurrent) {
        g.beginPath()
        g.arc(x, y, 28, 0, Math.PI * 2)
        g.fillStyle = 'rgba(250, 204, 21, 0.45)'
        g.fill()
      }

      const r = isCurrent ? 20 : shown ? 17 : 13
      g.beginPath()
      g.arc(x, y, r, 0, Math.PI * 2)
      g.fillStyle = shown ? LANE_COLOR[note.lane] : 'rgba(255,255,255,0.18)'
      g.fill()
      g.lineWidth = isCurrent ? 4 : 3
      g.strokeStyle = isCurrent ? '#facc15' : shown ? '#ffffff' : 'rgba(255,255,255,0.4)'
      g.stroke()

      if (shown) {
        draw.text(g, `${i + 1}`, x, y + 1, 17, '#ffffff')
      }
    })
  }

  /** 換玩家拍打階段畫面：作答進度條 + 玩家拍點圓珠網格 */
  private drawPlayScreen(g: CanvasRenderingContext2D, W: number, H: number) {
    // 上方精簡雙鼓 + 剩餘作答時間條
    const barY = 128
    const remainRatio = Math.max(0, Math.min(1, 1 - (this.now - this.playStartAt) / Math.max(0.1, this.playDuration)))

    // 左高音小鼓
    const lit0 = this.now < this.lit[0]
    draw.roundRect(g, 54, 108, 220, 68, 34, lit0 ? '#ff4d6d' : 'rgba(255,77,109,0.28)', '#ff4d6d', 3.5)
    draw.text(g, '🔔 左・高音', 164, 143, 28, '#ffffff')

    // 右低音小鼓
    const lit1 = this.now < this.lit[1]
    draw.roundRect(g, W - 274, 108, 220, 68, 34, lit1 ? '#3a86ff' : 'rgba(58,134,255,0.28)', '#3a86ff', 3.5)
    draw.text(g, '🥁 右・低音', W - 164, 143, 28, '#ffffff')

    // 中央作答時間條
    const barX = 310
    const barW = W - 620
    draw.roundRect(g, barX, barY, barW, 30, 15, 'rgba(15, 23, 42, 0.72)', 'rgba(255,255,255,0.25)', 2.5)
    if (remainRatio > 0.01) {
      draw.roundRect(
        g,
        barX + 4,
        barY + 4,
        Math.max(22, (barW - 8) * remainRatio),
        22,
        11,
        remainRatio < 0.25 ? '#ff4d6d' : '#4ade80',
      )
    }
    draw.text(g, '從你的第一下開始對拍子！', W / 2, barY + 52, 22, '#cbd5e1')

    // 玩家拍打進度卡片（1～8 人動態排布）
    const players = this.ctx.players
    const n = players.length
    const cols = n <= 2 ? n : n <= 4 ? 2 : n <= 6 ? 3 : 4
    const rows = Math.ceil(n / cols)
    const areaTop = 205
    const areaBottom = H - 24
    const padX = 44
    const gap = 18
    const cellW = (W - padX * 2 - gap * (cols - 1)) / cols
    const cellH = (areaBottom - areaTop - gap * (rows - 1)) / rows
    const targetNotes = this.logic.pattern.length

    players.forEach((p, i) => {
      const col = i % cols
      const row = Math.floor(i / cols)
      const x = padX + col * (cellW + gap)
      const y = areaTop + row * (cellH + gap)
      const taps = this.logic.taps.get(p.id) ?? []
      const done = taps.length >= targetNotes
      const flashing = this.now < (this.playerFlashAt.get(p.id) ?? -1)

      draw.roundRect(
        g,
        x,
        y,
        cellW,
        cellH,
        24,
        flashing ? 'rgba(255, 255, 255, 0.2)' : 'rgba(15, 23, 42, 0.78)',
        done ? '#4ade80' : flashing ? '#facc15' : p.hex,
        flashing || done ? 5 : 3.5,
      )

      // 玩家名稱與進度
      const nameSize = Math.min(28, cellH * 0.2)
      draw.text(g, `${p.emoji} ${p.name}`, x + 20, y + cellH * 0.26, nameSize, '#ffffff', 'left', 800, cellW - 50 - nameSize * 4)
      const statusText = done ? '✓ 完成！' : `${taps.length} / ${targetNotes}`
      draw.text(g, statusText, x + cellW - 20, y + cellH * 0.26, nameSize * 0.92, done ? '#4ade80' : '#fde047', 'right')

      // 即時拍點圓珠
      const count = Math.max(targetNotes, Math.min(taps.length, targetNotes + 4))
      const rowY = y + cellH * 0.68
      const usableW = cellW - 40
      const step = Math.min(44, usableW / Math.max(1, count))
      const startX = x + (cellW - step * count) / 2

      for (let k = 0; k < count; k++) {
        const cx = startX + step * k + step / 2
        const r = Math.min(18, step * 0.36)
        g.beginPath()
        g.arc(cx, rowY, r, 0, Math.PI * 2)
        if (k < taps.length) {
          g.fillStyle = LANE_COLOR[taps[k].lane]
          g.fill()
          g.lineWidth = 2.5
          g.strokeStyle = k >= targetNotes ? '#facc15' : '#ffffff'
          g.stroke()
        } else {
          g.lineWidth = 3
          g.strokeStyle = 'rgba(255,255,255,0.35)'
          g.stroke()
        }
      }
    })
  }

  /** 每輪公布畫面：上方完整節奏譜 + 下方每位玩家命中/誤差與連擊 */
  private drawResultScreen(g: CanvasRenderingContext2D, W: number, H: number) {
    // 上方正確節奏譜
    this.drawPatternTrack(g, W / 2, 166, 1060, 108, false)

    // 下方每位玩家詳細判定卡片
    const players = this.ctx.players
    const n = players.length
    const cols = n <= 2 ? n : n <= 4 ? 2 : n <= 6 ? 3 : 4
    const rows = Math.ceil(n / cols)
    const areaTop = 240
    const areaBottom = H - 24
    const padX = 44
    const gap = 16
    const cellW = (W - padX * 2 - gap * (cols - 1)) / cols
    const cellH = (areaBottom - areaTop - gap * (rows - 1)) / rows

    players.forEach((p, i) => {
      const col = i % cols
      const row = Math.floor(i / cols)
      const x = padX + col * (cellW + gap)
      const y = areaTop + row * (cellH + gap)
      const j = this.logic.lastRound.get(p.id)
      const allCorrect = !!j && j.miss === 0 && j.extra === 0 && j.points > 0

      draw.roundRect(
        g,
        x,
        y,
        cellW,
        cellH,
        22,
        allCorrect ? 'rgba(20, 83, 45, 0.72)' : 'rgba(15, 23, 42, 0.82)',
        allCorrect ? '#facc15' : p.hex,
        allCorrect ? 5 : 3.5,
      )

      const topSize = Math.min(26, cellH * 0.19)
      draw.text(g, `${p.emoji} ${p.name}`, x + 18, y + cellH * 0.22, topSize, '#ffffff', 'left', 800, cellW - 46 - topSize * 4)
      if (j) {
        draw.text(g, `+${j.points} 分`, x + cellW - 18, y + cellH * 0.22, topSize * 1.05, '#4ade80', 'right')
        this.drawJudgementRow(g, j, x + 16, y + cellH * 0.56, cellW - 32, cellH)

        const streak = maxStreak(j.perNote)
        const parts: string[] = []
        if (allCorrect) parts.push('🎉 全對')
        parts.push(`完美 ${j.perfect}`)
        if (streak >= 2) parts.push(`🔥 ${streak} 連擊`)
        if (j.extra > 0) parts.push(`多拍 -${j.extra}`)
        draw.text(
          g,
          parts.join(' ・ '),
          x + cellW / 2,
          y + cellH * 0.84,
          Math.min(20, cellH * 0.14),
          allCorrect ? '#fde047' : '#cbd5e1',
          'center',
          800,
          cellW - 16,
        )
      }
    })
  }

  private drawJudgementRow(g: CanvasRenderingContext2D, j: Judgement, x: number, y: number, w: number, h: number) {
    const marks = j.perNote.map((v) => (v === 3 ? '🌟' : v === 2 ? '⭐' : v === 1 ? '👍' : '❌'))
    const size = Math.min(34, h * 0.24, w / Math.max(1, marks.length))
    const totalW = size * marks.length
    const startX = x + (w - totalW) / 2
    marks.forEach((m, k) => {
      draw.text(g, m, startX + size * k + size / 2, y, size * 0.86)
    })
  }

  /** 透明 2D HUD 疊加層 */
  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.getRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '跟我拍拍 頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 頂部總時間倒數條
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

    // 左上角輪次膠囊（y = 92 >= 86，絕不與主持人工具列重疊）
    const round = Math.max(0, this.logic.round) + 1
    const tag =
      this.phase === 'intro' || this.phase === 'demo'
        ? `第 ${round}/${this.logic.rounds} 輪・👀 先聽示範`
        : this.phase === 'play'
          ? `第 ${round}/${this.logic.rounds} 輪・👏 換你拍！`
          : this.phase === 'result'
            ? `第 ${round}/${this.logic.rounds} 輪・✨ 結果公布`
            : '👏 跟我拍拍・準備開始'
    draw.roundRect(g, 36, 92, 390, 52, 26, 'rgba(15, 23, 42, 0.78)', '#facc15', 3)
    draw.text(g, tag, 231, 119, 25, '#ffffff')

    // 底部即時排名膠囊條
    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    // 本遊戲不播 BGM，避免干擾示範拍手音效
  }

  onPlayerDisconnected() {
    // 離散輸入，沒有連續狀態要歸零；斷線的人這輪沒拍就是 0 分
  }

  getResult() {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {
    this.destroyed = true
    this.playEnd?.()
    this.playEnd = null
    this.ctx.audio.stopBgm()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '020-copy-clap',
  thumbnail: '👏',
  instructions: ({ rounds }) => [
    '先聽示範，左鼓高音，右鼓低音。',
    '看到「換你！」就照著拍，從第一下開始算。',
    '拍對鼓得 3、2 或 1 分。拍錯鼓沒分，多拍扣 1 分。',
    rounds ? `共 ${rounds} 輪。${rounds > 1 ? '一輪比一輪長。' : ''}` : '記住左右順序和節奏！',
  ],
  controller: { type: 'rhythm', lanes: 2 },
  scoring: { unit: '分' },
  create: (ctx) => new CopyClap(ctx),
})
