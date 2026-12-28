import * as THREE from 'three'
import {
  defineGame,
  draw,
  three,
  type Canvas2D,
  type ControllerButton,
  type GameContext,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import {
  ANSWER_SEC,
  ITEM_NAMES,
  ObservationLogic,
  QUESTION_COUNT,
  generateQuiz,
  REVEAL_SEC,
  TOTAL_SEC,
  VIEW_SEC,
  type Question,
} from './logic'
import {
  buildDetectiveShowDecor,
  OPTION_COLORS,
  renderObservationLedScreen,
  type DetectiveDecorRefs,
} from './scene3d'

const PODIUM_SEC = 5.5

class ObservationTest implements MiniGame {
  private logic!: ObservationLogic
  private engine!: three.PartyThreeEngine
  private stage!: three.ShowStageRefs
  private decor!: DetectiveDecorRefs
  private podium!: three.PodiumRig
  private particles!: three.ParticleSystem
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0

  private podiumStartAt: number | null = null
  private done = false
  private swingUntil = new Map<string, number>()

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private baseCamZ = 15.0

  constructor(private ctx: GameContext) {
    // 5 題 ×（看 4 + 答 8 + 公布 3）= 75 秒；全員答完會提早進下一題
    ctx.duration = TOTAL_SEC
  }

  initialize() {
    this.logic = new ObservationLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
      generateQuiz(this.ctx.random, this.ctx.options?.questions ?? QUESTION_COUNT),
    )

    // 1. 建立 Three.js Low Poly 3D 偵探綜藝攝影棚引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x0f172a,
      skyBottom: 0x1e3a8a,
      fogColor: 0x172554,
      fogNear: 55,
      fogFar: 170,
      fov: 44,
    })

    // 2. 建立 3D 綜藝搶答舞台（1～8 隻動物 + 彩色搶答台 + 16:9 巨型 LED 大螢幕）
    this.stage = three.buildShowStage(this.ctx.players, { buzzers: true,
      floorColor: 0x1e293b,
      wallColor: 0x172554,
      screenW: 14.2,
      screenH: 7.8,
    })
    this.engine.scene.add(this.stage.root)

    // 3. 兩側專屬「觀察偵探秀」Low Poly 3D 裝飾（巨大放大鏡、聚光燈柱、證物柱、氣球柱）
    this.decor = buildDetectiveShowDecor()
    this.stage.root.add(this.decor.group)

    // 4. 賽後 3D 頒獎台（置於偏遠區域，賽後切換鏡頭至此）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 5. 3D 粒子系統（鎖定火花、答對彩紙、頒獎慶祝）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 6. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 依人數動態縮放鏡頭距離，確保 1～8 人與 LED 大螢幕完整入鏡
    const n = this.ctx.players.length
    this.baseCamZ = n <= 4 ? 14.8 : n <= 6 ? 15.5 : 16.3
    this.camPos.set(0, 7.2, this.baseCamZ + 2.2)
    this.camLook.set(0, 4.0, -1.8)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    this.updateLedScreen(0)

    // 賽前預覽動畫（倒數期間動物呼吸、放大鏡擺動與柔和運鏡）
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.stage.updateAmbient(dt, this.preTime)
      this.decor.update(dt, this.preTime)
      this.stage.chars.forEach((ch) => ch.update(dt))
      this.updateStageCamera(dt, this.preTime, true)
      this.updateLedScreen(this.preTime)
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    this.ctx.audio.startBgm(124)
    this.advance()
  }

  private buttonsFor(q: Question): ControllerButton[] {
    return q.options.map((label, i) => ({
      id: String(i),
      label,
      color: OPTION_COLORS[i % OPTION_COLORS.length],
      hint: ITEM_NAMES[label],
    }))
  }

  private totalText(id: string) {
    return `總分 ${this.logic.players.get(id)?.total ?? 0}`
  }

  private resetStageForRound(emissiveIntensity = 0.45) {
    this.swingUntil.clear()
    this.ctx.players.forEach((p) => {
      this.stage.chars.get(p.id)?.setAnimation('idle', 1)
      const light = this.stage.deskLights.get(p.id)
      if (light) {
        light.color.setHex(0xffffff)
        light.emissive.set(p.hex)
        light.emissiveIntensity = emissiveIntensity
      }
    })
  }

  private applyRevealReactions() {
    let anyCorrect = false
    this.ctx.players.forEach((p) => {
      const st = this.logic.players.get(p.id)
      const ch = this.stage.chars.get(p.id)
      const light = this.stage.deskLights.get(p.id)
      const ok = Boolean(st?.answered && st.answered.points > 0)

      if (ok) {
        anyCorrect = true
        if (light) {
          light.color.setHex(0x86efac)
          light.emissive.setHex(0x22c55e)
          light.emissiveIntensity = 1.6
        }
        ch?.setAnimation('victory', 1.15)
        if (ch) {
          const pos = ch.root.position
          this.particles.spawnSparks(pos.x, 2.25, pos.z, 0x4ade80, 12)
          this.particles.spawnConfetti(pos.x, 2.75, pos.z, 20)
        }
      } else {
        if (light) {
          light.color.setHex(0xfca5a5)
          light.emissive.setHex(0xef4444)
          light.emissiveIntensity = 1.25
        }
        ch?.setAnimation('lose', 1)
      }
    })

    if (anyCorrect) {
      this.ctx.audio.success()
      this.ctx.audio.score()
    } else {
      this.ctx.audio.fail()
    }
  }

  private enterPodium(now: number) {
    if (this.podiumStartAt !== null || this.done) return
    this.podiumStartAt = now
    this.swingUntil.clear()
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()

    const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
    this.podium.placeCharacters(ranks, this.stage.chars, this.particles)
  }

  /** 推進階段並通知手機 */
  private advance() {
    if (this.podiumStartAt !== null || this.done) return
    const ev = this.logic.tick(this.now, this.ctx.now())
    if (!ev) return
    const q = this.logic.question
    const n = this.logic.index + 1
    if (ev === 'view') {
      this.ctx.audio.whoosh()
      this.resetStageForRound(0.4)
      this.ctx.sendToPlayers({ prompt: `第 ${n} 題：👀 仔細看主畫面！`, buttons: [], locked: true })
    } else if (ev === 'answer' && q) {
      this.ctx.audio.tick()
      this.resetStageForRound(0.65)
      this.ctx.sendToPlayers({ prompt: q.prompt, buttons: this.buttonsFor(q), locked: false })
    } else if (ev === 'reveal' && q) {
      const right = q.options[q.answer]
      this.logic.players.forEach((p, id) => {
        const mark = !p.answered ? '⌛ 沒作答' : p.answered.points > 0 ? `✅ +${p.answered.points}` : '❌ 答錯'
        this.ctx.sendToPlayers(
          { prompt: `正解：${right}`, buttons: [], locked: true, score: `${mark}（${this.totalText(id)}）` },
          [id],
        )
      })
      this.applyRevealReactions()
    } else if (ev === 'done') {
      this.ctx.sendToPlayers({ prompt: '🏆 測驗結束！看主畫面頒獎典禮！', buttons: [], locked: true })
      this.enterPodium(this.now)
    }
  }

  onPlayerInput(input: PlayerInput) {
    if (this.podiumStartAt !== null || this.done) return
    if (input.inputType !== 'press') return
    const choice = Number(input.inputData?.id)
    const pts = this.logic.answer(input.playerId, choice, this.ctx.inputTime(input))
    if (pts === null) return
    this.ctx.audio.beep(660, 0.08)

    // 3D 互動：鎖定作答時搶答台亮青白燈 + swing + 火花粒子
    const id = input.playerId
    const light = this.stage.deskLights.get(id)
    if (light) {
      light.color.setHex(0xe0f2fe)
      light.emissive.setHex(0x38bdf8)
      light.emissiveIntensity = 1.45
    }
    const ch = this.stage.chars.get(id)
    if (ch) {
      ch.setAnimation('swing', 1.25)
      this.swingUntil.set(id, this.now + 0.65)
      const pos = ch.root.position
      this.particles.spawnSparks(pos.x, 1.45, pos.z + 0.95, 0x38bdf8, 12)
    }

    // 這一下讓全員答完的話，下一個 frame 就會公布，不用再送一次
    if (!this.logic.allAnswered()) {
      this.ctx.sendToPlayers({ prompt: '已作答，等待公布…', locked: true }, [id])
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.podiumStartAt !== null) {
      if (!this.done) {
        const elapsed = now - this.podiumStartAt
        this.stage.updateAmbient(safeDt, now)
        this.decor.update(safeDt, now)
        this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
        this.stage.chars.forEach((ch) => ch.update(safeDt))
        this.particles.update(safeDt)
        if (elapsed >= PODIUM_SEC) {
          this.done = true
          this.ctx.end()
        }
      }
      this.engine.render()
      this.renderHud()
      return
    }

    this.advance()

    // 鎖定後的短暫 swing 動作結束後回復待命
    if (this.logic.phase === 'answer') {
      this.swingUntil.forEach((until, id) => {
        if (now >= until) {
          this.swingUntil.delete(id)
          this.stage.chars.get(id)?.setAnimation('idle', 1)
        }
      })
    }

    this.stage.updateAmbient(safeDt, now)
    this.decor.update(safeDt, now)
    this.stage.chars.forEach((ch) => ch.update(safeDt))
    this.particles.update(safeDt)
    this.updateStageCamera(safeDt, now, false)
    this.updateLedScreen(now)

    this.engine.render()
    this.renderHud()
  }

  private updateStageCamera(dt: number, t: number, isPreview: boolean) {
    const phase = this.logic.phase
    const swayX = isPreview
      ? Math.sin(t * 0.65) * 1.15
      : phase === 'view'
        ? Math.sin(t * 0.35) * 0.16
        : Math.sin(t * 0.45) * 0.38
    const zoomAdjust = isPreview ? 0.85 : phase === 'view' ? -1.1 : phase === 'reveal' ? -0.45 : 0
    const camY = phase === 'view' ? 5.25 : 4.9
    const lookY = phase === 'view' ? 4.45 : 3.95

    const desiredPos = new THREE.Vector3(swayX, camY, this.baseCamZ + zoomAdjust)
    const desiredLook = new THREE.Vector3(swayX * 0.2, lookY, -1.8)

    const k = Math.min(1, dt * 4.5 + (dt === 0 ? 1 : 0))
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private updateLedScreen(ambientTime: number) {
    const L = this.logic
    const sincePhase = Math.max(0, this.now - L.phaseStart)
    renderObservationLedScreen(this.stage.screenCtx, {
      started: this.started,
      phase: L.phase,
      index: L.index,
      question: L.question,
      sincePhase,
      ambientTime,
      players: this.ctx.players,
      playerStates: L.players,
    })
    if (this.stage.screenCtx) {
      this.stage.screenTex.needsUpdate = true
    }
  }

  private buildHudRanks(): three.RankItem[] {
    const L = this.logic
    const scores = L.scores()
    const stats: Record<string, string> = {}

    this.ctx.players.forEach((p) => {
      const st = L.players.get(p.id)
      const total = scores[p.id] ?? 0
      if (L.phase === 'answer') {
        const mark = st?.answered ? '🔒' : st?.active ? '🤔' : '💤'
        stats[p.id] = `${total}分 ${mark}`
      } else if (L.phase === 'reveal') {
        const mark = !st?.answered ? '⌛' : st.answered.points > 0 ? `+${st.answered.points}` : '✗'
        stats[p.id] = `${total}分 ${mark}`
      } else {
        stats[p.id] = `${total}分`
      }
    })
    return three.rankByScores(this.ctx.players, scores, stats)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null || this.done) {
      const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
      three.drawPodiumHud(g, '觀察力偵探秀頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    const L = this.logic
    const q = L.question
    const t = Math.max(0, this.now - L.phaseStart)
    const total = L.phase === 'view' ? VIEW_SEC : L.phase === 'answer' ? ANSWER_SEC : REVEAL_SEC
    if (L.phase === 'view' || L.phase === 'answer' || L.phase === 'reveal') {
      draw.timerBar(g, Math.max(0, total - t), total)
    } else {
      draw.timerBar(g, this.ctx.duration, this.ctx.duration)
    }

    // 左上題號膠囊（y = 86 避開主持人左上固定標題徽章，且不重複畫遊戲名稱）
    const num = Math.max(1, Math.min(L.index + 1, L.questions.length))
    draw.roundRect(g, 36, 86, 236, 48, 24, 'rgba(15, 23, 42, 0.82)', '#facc15', 3)
    draw.text(
      g,
      !this.started || !q ? '🔍 準備中…' : `🔍 第 ${num} / ${L.questions.length} 題`,
      154,
      111,
      24,
      '#fde047',
      'center',
      900,
    )

    // 右上階段狀態膠囊（y = 86 避開右上工具列）
    if (this.started && q) {
      const phaseLabel =
        L.phase === 'view' ? '👀 仔細觀察' : L.phase === 'answer' ? '❓ 快問快答' : '✨ 答案揭曉'
      const phaseBorder = L.phase === 'view' ? '#facc15' : L.phase === 'answer' ? '#38bdf8' : '#4ade80'
      draw.roundRect(g, width - 36 - 216, 86, 216, 48, 24, 'rgba(15, 23, 42, 0.82)', phaseBorder, 3)
      draw.text(g, phaseLabel, width - 36 - 108, 111, 24, '#ffffff', 'center', 900)
    }

    // 底部緊湊即時排名膠囊條（2～8 人防重疊）
    three.drawHudRankBar(g, this.ctx.players, this.buildHudRanks(), width, height)
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    if (this.started && this.podiumStartAt === null && !this.done) {
      this.ctx.audio.resumeBgm()
    }
  }

  onPlayerDisconnected(playerId: string) {
    this.logic.setActive(playerId, false)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.setActive(playerId, true)
    if (this.podiumStartAt !== null || this.done) {
      this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！看主畫面頒獎典禮！', buttons: [], locked: true }, [playerId])
      return
    }
    const q = this.logic.question
    const st = this.logic.players.get(playerId)
    if (this.logic.phase === 'answer' && q && !st?.answered) {
      this.ctx.sendToPlayers({ prompt: q.prompt, buttons: this.buttonsFor(q), locked: false }, [playerId])
    } else {
      this.ctx.sendToPlayers({ prompt: '等待下一題…', buttons: [], locked: true, score: this.totalText(playerId) }, [playerId])
    }
  }

  getResult() {
    if (!this.done) return null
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
  gameId: '008-observation-test',
  thumbnail: '🔍',
  instructions: [
    `每題主畫面先顯示一幅圖 ${VIEW_SEC} 秒，記住上面有什麼`,
    `圖蓋掉後回答問題，在手機上點選答案（限時 ${ANSWER_SEC} 秒，每題只能答一次）`,
    `答對越快分數越高（最高 100、最低 30），答錯 0 分；共 ${QUESTION_COUNT} 題`,
  ],
  controller: { type: 'multi-button', buttons: [] },
  scoring: { unit: '分' },
  create: (ctx) => new ObservationTest(ctx),
})
