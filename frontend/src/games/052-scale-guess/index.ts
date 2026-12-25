import { PhoneVisualSync, type PhoneVisual } from '@/sdk/phone-visual'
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
  ANSWER_SEC,
  makeQuestions,
  QUESTIONS,
  questionText,
  REVEAL_SEC,
  ScaleGuessLogic,
} from './logic'
import { buildLabDecor, OPTION_COLORS, renderLedScreen, type LabDecorRefs } from './scene3d'

type Phase = 'wait' | 'ask' | 'reveal' | 'podium' | 'done'

const PODIUM_SEC = 5.5

class ScaleGuess implements MiniGame {
  private phoneVisual?: PhoneVisualSync
  private syncPhoneVisual(targets?: string[]) {
    if (!this.started || this.podiumStartAt !== null) return
    ;(this.phoneVisual ??= new PhoneVisualSync(this.ctx)).update(this.now, id => this.buildPhoneVisual(id), targets)
  }
  private buildPhoneVisual(_id: string): PhoneVisual | null {
    const q=this.logic.question;if(this.phase!=='ask'||!q)return null
return {kind:'grid',title:questionText(q),rows:q.clues.length,cols:3,cells:q.clues.flatMap(c=>[{text:c.left.map(i=>q.items[i]).join(''),color:'#334155'},{text:c.rel==='='?'＝':c.rel==='>'?'＞':'＜',color:'#1e293b'},{text:c.right.map(i=>q.items[i]).join(''),color:'#334155'}])}
  }
  private logic!: ScaleGuessLogic
  private engine!: three.PartyThreeEngine
  private stage!: three.ShowStageRefs
  private decor!: LabDecorRefs
  private podium!: three.PodiumRig
  private particles!: three.ParticleSystem
  private hud!: Canvas2D

  private now = 0
  private phase: Phase = 'wait'
  private phaseAt = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0

  private closeTimer: (() => void) | null = null
  private nextTimer: (() => void) | null = null
  private podiumStartAt: number | null = null
  private jumpUntil = new Map<string, number>()

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new ScaleGuessLogic(
      this.ctx.players.map((p) => p.id),
      makeQuestions(this.ctx.random, this.ctx.options?.questions ?? QUESTIONS),
    )

    // 1. 建立 Three.js 3D 引擎（實驗室深藍科技綜藝配色）
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x0b1120,
      skyBottom: 0x1e293b,
      fogColor: 0x132038,
      fogNear: 55,
      fogFar: 170,
      fov: 44,
    })

    // 2. 建立 3D 綜藝答題舞台（1~8 隻動物 + 發光搶答台 + 中央巨型 3D LED 大螢幕）
    this.stage = three.buildShowStage(this.ctx.players, { buzzers: true,
      floorColor: 0x1e293b,
      wallColor: 0x0f2942,
      screenW: 14.2,
      screenH: 7.8,
    })
    this.engine.scene.add(this.stage.root)

    // 3. 兩側實驗室砝碼、旋轉齒輪、發光燒瓶與迷你搖擺天平裝飾
    this.decor = buildLabDecor()
    this.stage.root.add(this.decor.group)

    // 4. 共用 3D 頒獎台（置於偏遠區域，賽後切換運鏡至此）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 5. 3D 粒子系統（答對星光、搶答火花、頒獎彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 6. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始鏡頭（開場從稍高角度滑向舞台正面）
    this.camPos.set(0, 8.2, 18.5)
    this.camLook.set(0, 4.1, -1.6)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    this.updateLedScreen(0)

    // 賽前倒數期間的預覽運鏡與角色呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.stage.updateAmbient(dt, this.preTime)
      this.decor.update(dt, this.preTime)
      this.stage.chars.forEach((ch) => ch.update(dt))
      this.updateStageCamera(dt, this.preTime)
      this.updateLedScreen(this.preTime)
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    this.ctx.audio.startBgm(128)
    this.nextQuestion()
  }

  private setPhase(p: Phase) {
    this.phase = p
    this.phaseAt = this.ctx.gameTime()
  }

  private clearTimers() {
    this.closeTimer?.()
    this.closeTimer = null
    this.nextTimer?.()
    this.nextTimer = null
  }

  private nextQuestion() {
    this.clearTimers()
    if (!this.logic.begin(this.ctx.now())) return this.enterPodium(this.now)
    const q = this.logic.question!
    this.setPhase('ask')
    this.jumpUntil.clear()
    this.ctx.audio.whoosh()

    // 重置動物動作與搶答台燈色
    this.ctx.players.forEach((p) => {
      const ch = this.stage.chars.get(p.id)
      ch?.setAnimation('idle', 1)
      const mat = this.stage.deskLights.get(p.id)
      if (mat) {
        mat.color.setHex(0xffffff)
        mat.emissive.set(p.hex)
        mat.emissiveIntensity = 0.45
      }
    })

    this.ctx.sendToPlayers({
      phoneVisual: this.buildPhoneVisual(''),
      prompt: `第 ${this.logic.index + 1} 題：${questionText(q)}`,
      buttons: q.options.map((o, i) => ({ id: String(i), label: o, color: OPTION_COLORS[i] })),
      columns: 2,
      locked: false,
    })

    this.closeTimer = this.ctx.after(ANSWER_SEC, () => this.reveal())
  }

  private reveal() {
    if (this.phase !== 'ask') return
    this.clearTimers()
    this.logic.close()
    this.setPhase('reveal')
    this.ctx.sendToPlayers({phoneVisual:null})
    const q = this.logic.question!
    const ans = q.options[q.answerIndex]

    let anyCorrect = false
    this.ctx.players.forEach((p) => {
      const a = this.logic.answers.get(p.id)
      const ch = this.stage.chars.get(p.id)
      const mat = this.stage.deskLights.get(p.id)

      if (a?.correct) {
        anyCorrect = true
        ch?.setAnimation('victory', 1.15)
        if (mat) {
          mat.color.setHex(0x4ade80)
          mat.emissive.setHex(0x22c55e)
          mat.emissiveIntensity = 1.5
        }
        if (ch) {
          const pos = ch.root.position
          this.particles.spawnSparks(pos.x, 2.1, pos.z, 0xfacc15, 10)
          this.particles.spawnConfetti(pos.x, 2.4, pos.z, 14)
        }
      } else {
        ch?.setAnimation('lose', 1)
        if (mat) {
          mat.color.setHex(0xf87171)
          mat.emissive.setHex(0xef4444)
          mat.emissiveIntensity = 1.25
        }
      }

      const prompt = !a ? `沒作答，答案是 ${ans}` : a.correct ? `答對！+${a.points}` : `答錯，答案是 ${ans}`
      this.ctx.sendToPlayers({ prompt, locked: true, score: `總分 ${this.logic.totals.get(p.id)}` }, [p.id])
    })

    if (anyCorrect) {
      this.ctx.audio.success()
      this.ctx.audio.score()
    } else {
      this.ctx.audio.fail()
    }

    this.nextTimer = this.ctx.after(REVEAL_SEC, () => {
      if (this.phase !== 'reveal') return
      if (this.logic.finished) this.enterPodium(this.now)
      else this.nextQuestion()
    })
  }

  private enterPodium(now: number) {
    if (this.phase === 'podium' || this.phase === 'done') return
    this.clearTimers()
    this.logic.close()
    this.phase = 'podium'
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', buttons: [], locked: true })

    const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
    this.podium.placeCharacters(ranks, this.stage.chars, this.particles)
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press' || this.phase !== 'ask') return
    const choice = Number(input.inputData?.id)
    const r = this.logic.answer(input.playerId, choice, this.ctx.inputTime(input))
    if (r === 'ignored') return

    // 鎖定作答回饋：清脆音效 + 搶答台亮青藍燈 + 動物小跳 + 星光
    this.ctx.audio.beep(660, 0.06, 'triangle', 0.08)
    const ch = this.stage.chars.get(input.playerId)
    if (ch) {
      ch.setAnimation('jump', 1.3)
      this.jumpUntil.set(input.playerId, this.now + 0.55)
      this.particles.spawnSparks(ch.root.position.x, 1.35, ch.root.position.z + 0.95, 0x38bdf8, 6)
    }
    const mat = this.stage.deskLights.get(input.playerId)
    if (mat) {
      mat.color.setHex(0xe0f2fe)
      mat.emissive.setHex(0x38bdf8)
      mat.emissiveIntensity = 1.1
    }

    this.ctx.sendToPlayers(
      { prompt: `你選了 ${this.logic.question!.options[choice]}，等待公布…`, locked: true },
      [input.playerId],
    )
    if (this.logic.allAnswered()) this.reveal()
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.started && this.phase !== 'podium' && this.phase !== 'done' && now >= this.ctx.duration) {
      this.enterPodium(now)
    }

    if (this.phase === 'podium' && this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.stage.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.phase = 'done'
        this.ctx.end()
      }
    } else if (this.phase !== 'done') {
      // 作答鎖定後的短暫跳躍結束後恢復待命
      if (this.phase === 'ask') {
        this.jumpUntil.forEach((until, id) => {
          if (now >= until) {
            this.jumpUntil.delete(id)
            this.stage.chars.get(id)?.setAnimation('idle', 1)
          }
        })
      }

      this.stage.updateAmbient(safeDt, now)
      this.decor.update(safeDt, now)
      this.stage.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      this.updateStageCamera(safeDt, now)
      this.updateLedScreen(now)
    }

    this.engine.render()
    this.renderHud()
    this.syncPhoneVisual()
  }

  private updateStageCamera(dt: number, t: number) {
    const n = this.ctx.players.length
    const baseZ = 14.4 + Math.max(0, n - 4) * 0.35
    const revealZoom = this.phase === 'reveal' ? -0.55 : 0
    const swayX = Math.sin(t * 0.45) * 0.35
    const desiredPos = new THREE.Vector3(swayX, 4.9, baseZ + revealZoom)
    const desiredLook = new THREE.Vector3(0, 3.8, -1.6)
    const k = Math.min(1, dt * 4.5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private updateLedScreen(ambientTime: number) {
    const q = this.logic.question
    const sincePhase = Math.max(0, this.now - this.phaseAt)
    const timeLeft = this.phase === 'ask' ? Math.max(0, ANSWER_SEC - sincePhase) : 0
    renderLedScreen(this.stage.screenCtx, {
      phase: this.phase,
      question: q,
      questionIndex: this.logic.index,
      totalQuestions: this.logic.questions.length,
      questionPrompt: q ? questionText(q) : '',
      timeLeft,
      answerSec: ANSWER_SEC,
      sincePhase,
      ambientTime,
      answeredCount: this.logic.answers.size,
      totalPlayers: this.ctx.players.length,
    })
    if (this.stage.screenCtx) {
      this.stage.screenTex.needsUpdate = true
    }
  }

  private buildHudRanks(): three.RankItem[] {
    const scores = this.logic.scores()
    const stats: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const total = scores[p.id] ?? 0
      const a = this.logic.answers.get(p.id)
      if (this.phase === 'ask') {
        stats[p.id] = `${total}分 ${a ? '✅' : '🤔'}`
      } else if (this.phase === 'reveal') {
        const mark = !a ? '💤' : a.correct ? `+${a.points}` : '✖'
        stats[p.id] = `${total}分 ${mark}`
      } else {
        stats[p.id] = `${total} 分`
      }
    })
    return three.rankByScores(this.ctx.players, scores, stats)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.phase === 'podium' || this.phase === 'done') {
      const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
      three.drawPodiumHud(g, '天平猜重頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)
    const ranks = this.buildHudRanks()
    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    if (this.started && this.podiumStartAt === null) {
      this.ctx.audio.resumeBgm()
    }
  }

  onPlayerReconnected(playerId: string) { this.syncPhoneVisual([playerId]) }

  onPlayerDisconnected() {
    // 離散作答，沒有連續狀態；斷線的人沒答就是 0 分
  }

  getResult() {
    if (this.phase !== 'done') return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {
    this.destroyed = true
    this.clearTimers()
    this.ctx.audio.stopBgm()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '052-scale-guess',
  thumbnail: '⚖️',
  instructions: [
    '3D 實驗室大螢幕會顯示幾座天平：往下沉的那邊比較重，水平代表一樣重',
    '根據天平推理，回答「哪個最重？」或「1 個 🍎 等於幾個 🍇？」',
    '在手機上選答案，答對越早分數越高（100、70、50…），答錯 0 分；共 6 題',
  ],
  controller: { type: 'multi-button', buttons: [], columns: 2 },
  scoring: { unit: '分' },
  create: (ctx) => new ScaleGuess(ctx),
})
