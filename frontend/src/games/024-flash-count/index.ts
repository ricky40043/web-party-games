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
import { ANSWER_MS, flashSeconds, FlashCountLogic, makeQuestion, QUESTIONS } from './logic'
import {
  buildFlashCircusStage,
  OPTION_COLORS,
  renderCircusScreen,
  type FlashCircusStage,
  type StagePhase,
} from './scene3d'

const REVEAL = 1.15 // 公布秒數（6 題最壞情況剛好塞進 50 秒）
const PODIUM_SEC = 5.5

class FlashCount implements MiniGame {
  private logic!: FlashCountLogic
  private engine!: three.PartyThreeEngine
  private stage!: FlashCircusStage
  private particles!: three.ParticleSystem
  private podium!: three.PodiumRig
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private ended = false
  private preTime = 0
  private preLastMs = 0

  private phase: StagePhase = 'wait'
  private phaseAt = 0
  private askAtMs = 0
  private closeTimer: (() => void) | null = null
  private podiumStartAt: number | null = null

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new FlashCountLogic(this.ctx.players.map((p) => p.id), this.ctx.options?.questionCount ?? QUESTIONS)

    // 1. 建立 Three.js 魔法馬戲團夜空派對引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x1e1b4b,
      skyBottom: 0x4c1d95,
      fogColor: 0x2e1065,
      fogNear: 55,
      fogFar: 170,
      fov: 44,
    })

    // 2. 建立專屬 3D 魔法馬戲團閃現綜藝舞台
    this.stage = buildFlashCircusStage(this.ctx.players)
    this.engine.scene.add(this.stage.show.root)

    // 3. 建立 3D 粒子系統與 3D 頒獎台（置於偏遠區域 Z=80）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 4. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 5. 開場預覽鏡頭起點
    this.camPos.set(-8.5, 9.8, 21.5)
    this.camLook.set(0, 4.4, -2.0)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    renderCircusScreen(this.stage, {
      phase: 'wait',
      question: null,
      questionIndex: 0,
      phaseElapsed: 0,
      flashDuration: 1.5,
      answeredCount: 0,
      totalPlayers: this.ctx.players.length,
      time: 0,
    })

    // 賽前倒數預覽運鏡與 3D 動物呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.stage.updateAmbient(dt, this.preTime, false)
      this.stage.show.chars.forEach((ch) => ch.update(dt))
      this.updateIntroCamera(dt)
      renderCircusScreen(this.stage, {
        phase: 'wait',
        question: null,
        questionIndex: 0,
        phaseElapsed: this.preTime,
        flashDuration: 1.5,
        answeredCount: 0,
        totalPlayers: this.ctx.players.length,
        time: this.preTime,
      })
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    this.ctx.audio.startBgm(132)
    this.nextQuestion()
  }

  private setPhase(p: StagePhase) {
    this.phase = p
    this.phaseAt = this.ctx.gameTime()
  }

  private nextQuestion() {
    if (this.podiumStartAt !== null) return
    const q = this.logic.index + 1
    this.logic.begin(makeQuestion(q, this.ctx.random))
    this.setPhase('flash')

    // 重置所有搶答台燈效與動物待機動畫
    this.ctx.players.forEach((p) => {
      this.stage.setDeskLight(p.id, 'idle', p.hex)
      const ch = this.stage.show.chars.get(p.id)
      ch?.setAnimation('idle', 1)
    })

    this.ctx.audio.whoosh()
    this.particles.spawnSparks(-6.8, 5.6, -4.0, 0xfacc15, 8)
    this.particles.spawnSparks(6.8, 5.6, -4.0, 0x38bdf8, 8)

    this.ctx.sendToPlayers({ prompt: `第 ${q + 1} 題：看清楚！👀`, buttons: [], locked: true })
    this.ctx.after(flashSeconds(q), () => this.phase === 'flash' && this.ask())
  }

  private ask() {
    if (this.podiumStartAt !== null) return
    const q = this.logic.question!
    this.setPhase('ask')
    this.logic.openAnswers()
    this.askAtMs = this.ctx.now()
    this.ctx.audio.tick()
    this.ctx.sendToPlayers({
      prompt: `剛才有幾個${q.target}？`,
      buttons: q.options.map((v, i) => ({ id: String(v), label: String(v), color: OPTION_COLORS[i] })),
      columns: 2,
      locked: false,
    })
    this.closeTimer = this.ctx.after(ANSWER_MS / 1000, () => this.reveal())
  }

  private reveal() {
    if (this.phase !== 'ask' || this.podiumStartAt !== null) return
    this.closeTimer?.()
    this.closeTimer = null
    this.logic.close()
    this.setPhase('reveal')

    const q = this.logic.question!
    let anyCorrect = false

    this.ctx.players.forEach((p) => {
      const a = this.logic.answers.get(p.id)
      const ch = this.stage.show.chars.get(p.id)
      const isCorrect = Boolean(a && a.points > 0)

      if (isCorrect) {
        anyCorrect = true
        this.stage.setDeskLight(p.id, 'correct', p.hex)
        ch?.setAnimation('victory', 1.15)
        if (ch) {
          this.particles.spawnConfetti(ch.root.position.x, 2.8, ch.root.position.z, 26)
        }
      } else {
        this.stage.setDeskLight(p.id, 'wrong', p.hex)
        ch?.setAnimation('lose', 1)
      }

      const prompt = !a
        ? `沒作答，答案是 ${q.count}`
        : a.points > 0
          ? `答對！+${a.points}`
          : `答錯，答案是 ${q.count}`
      this.ctx.sendToPlayers({ prompt, locked: true, score: `總分 ${this.logic.totals.get(p.id)}` }, [p.id])
    })

    if (anyCorrect) {
      this.ctx.audio.success()
      this.ctx.audio.score()
    } else {
      this.ctx.audio.fail()
    }

    this.ctx.after(REVEAL, () => {
      if (this.phase !== 'reveal' || this.podiumStartAt !== null) return
      if (this.logic.finished) this.enterPodium(this.now)
      else this.nextQuestion()
    })
  }

  private enterPodium(now: number) {
    if (this.podiumStartAt !== null) return
    this.closeTimer?.()
    this.closeTimer = null
    if (this.phase === 'ask') this.logic.close()

    this.podiumStartAt = now
    this.phase = 'podium'
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 結束！看大螢幕頒獎典禮！', buttons: [], locked: true })

    const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
    this.podium.placeCharacters(ranks, this.stage.show.chars, this.particles)
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press' || this.phase !== 'ask' || this.podiumStartAt !== null) return
    const value = Number(input.inputData?.id)
    if (!Number.isFinite(value)) return
    const elapsed = this.ctx.inputTime(input) - this.askAtMs
    if (!this.logic.answer(input.playerId, value, elapsed)) return

    // 鎖定作答視覺與音效回饋：搶答台亮燈 + 揮手動畫 + 火花
    const player = this.ctx.player(input.playerId)
    const ch = this.stage.show.chars.get(input.playerId)
    if (player) {
      this.stage.setDeskLight(input.playerId, 'locked', player.hex)
    }
    if (ch) {
      ch.setAnimation('swing', 1.35)
      const sparkColor = player ? new THREE.Color(player.hex).getHex() : 0xfacc15
      this.particles.spawnSparks(ch.root.position.x, 1.45, ch.root.position.z + 0.92, sparkColor, 12)
    }
    this.ctx.audio.beep(660, 0.08, 'triangle', 0.08)

    this.ctx.sendToPlayers({ prompt: `你選了 ${value}，等待公布…`, locked: true }, [input.playerId])
    if (this.logic.allAnswered()) this.reveal()
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.started && this.podiumStartAt === null && now >= this.ctx.duration) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.stage.show.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)

      if (elapsed >= PODIUM_SEC && !this.ended) {
        this.ended = true
        this.ctx.end()
      }
    } else if (this.started) {
      const excited = this.phase === 'flash' || this.phase === 'reveal'
      this.stage.updateAmbient(safeDt, now, excited)
      this.stage.show.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      this.updateStageCamera(safeDt)

      const qIdx = Math.max(0, this.logic.index)
      renderCircusScreen(this.stage, {
        phase: this.phase,
        question: this.logic.question,
        questionIndex: qIdx,
        phaseElapsed: Math.max(0, now - this.phaseAt),
        flashDuration: flashSeconds(qIdx),
        answeredCount: this.logic.answers.size,
        totalPlayers: this.ctx.players.length,
        time: now,
      })
    } else {
      this.stage.updateAmbient(0, 0, false)
      this.stage.show.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    const extraZ = Math.max(0, this.ctx.players.length - 4) * 0.45
    const startPos = new THREE.Vector3(-8.5, 9.8, 21.5 + extraZ)
    const readyPos = new THREE.Vector3(0, 5.4, 16.8 + extraZ)
    const startLook = new THREE.Vector3(0, 4.4, -2.0)
    const readyLook = new THREE.Vector3(0, 4.2, -1.6)

    this.camPos.lerpVectors(startPos, readyPos, ease)
    this.camLook.lerpVectors(startLook, readyLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updateStageCamera(dt: number) {
    const extraZ = Math.max(0, this.ctx.players.length - 4) * 0.45
    const swayX = Math.sin(this.now * 0.55) * 0.35

    let targetPos: THREE.Vector3
    let targetLook: THREE.Vector3

    if (this.phase === 'flash') {
      // 閃現時微幅聚焦 3D LED 大螢幕，讓每一個目標物件清晰放大
      targetPos = new THREE.Vector3(swayX * 0.3, 5.55, 13.8)
      targetLook = new THREE.Vector3(0, 5.2, -4.4)
    } else {
      // 作答與揭曉時完整呈現大螢幕與 1～8 隻動物搶答台
      targetPos = new THREE.Vector3(swayX, 5.35, 16.8 + extraZ)
      targetLook = new THREE.Vector3(0, 4.2, -1.5)
    }

    const k = Math.min(1, dt * 4.8)
    this.camPos.lerp(targetPos, k)
    this.camLook.lerp(targetLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '數字閃現頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 頂部倒數條
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

    // 左上題號補充膠囊（y = 92 >= 86，絕不與主持人工具列重疊）
    const num = Math.max(0, this.logic.index) + 1
    draw.roundRect(g, 36, 92, 236, 54, 27, 'rgba(15, 23, 42, 0.82)', '#facc15', 3.5)
    draw.text(g, `🎪 第 ${num} / ${this.logic.questionCount} 題`, 154, 120, 26, '#fde047')

    // 右上階段提示膠囊（y = 92 >= 86）
    const stageBadge =
      this.phase === 'flash'
        ? { text: '👀 閃現記憶中', border: '#facc15', color: '#fde047' }
        : this.phase === 'ask'
          ? { text: `📱 作答中 (${this.logic.answers.size}/${this.ctx.players.length})`, border: '#38bdf8', color: '#e0f2fe' }
          : this.phase === 'reveal'
            ? { text: '✨ 正解揭曉！', border: '#4ade80', color: '#86efac' }
            : { text: '🎪 準備開始', border: '#c084fc', color: '#f3e8ff' }
    draw.roundRect(g, width - 296, 92, 260, 54, 27, 'rgba(15, 23, 42, 0.82)', stageBadge.border, 3.5)
    draw.text(g, stageBadge.text, width - 166, 120, 24, stageBadge.color)

    // 底部緊湊排名膠囊條（2～8 人防重疊，改顯示簡潔分數）
    const hudRanks = ranks.map((r) => ({
      ...r,
      stat: `${Math.round(r.score)} 分`,
    }))
    three.drawHudRankBar(g, this.ctx.players, hudRanks, width, height)
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    if (this.started && this.podiumStartAt === null) {
      this.ctx.audio.resumeBgm()
    }
  }

  onPlayerDisconnected() {
    // 離散作答，沒有連續狀態；斷線的人沒答就是 0 分
  }

  getResult() {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {
    this.destroyed = true
    this.closeTimer?.()
    this.closeTimer = null
    this.ctx.audio.stopBgm()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '024-flash-count',
  thumbnail: '🔢',
  instructions: [
    '3D 魔法馬戲團大螢幕會快速閃過一群物件，只出現一下下！',
    '接著問「剛才有幾個某某？」，在手機上選出數量',
    '答對越快分數越高（100～40 分），答錯 0 分；共 6 題',
  ],
  controller: { type: 'multi-button', buttons: [], columns: 2 },
  scoring: { unit: '分' },
  create: (ctx) => new FlashCount(ctx),
})
