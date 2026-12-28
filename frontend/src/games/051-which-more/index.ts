import { realSeconds } from '@/sdk/time-scale'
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
  CHOICE_LABEL,
  QUESTIONS,
  REVEAL_SEC,
  SHOW_SEC,
  WhichMoreLogic,
  makeQuestions,
  type Choice,
  type Side,
} from './logic'

const PODIUM_SEC = 5.5
const CHOICE_COLOR: Record<Choice, string> = { left: '#ff4d6d', right: '#3a86ff', same: '#9b5de5' }

const SCREEN_AREAS = {
  left: { x: 34, y: 84, w: 576, h: 602, bg: '#fff1f5', edge: '#ff4d6d' },
  right: { x: 670, y: 84, w: 576, h: 602, bg: '#eff6ff', edge: '#3a86ff' },
}

type Phase = 'wait' | 'show' | 'cover' | 'reveal' | 'podium' | 'done'

class WhichMore implements MiniGame {
  private phoneVisual?: PhoneVisualSync
  private syncPhoneVisual(targets?: string[]) {
    if (!this.started || this.podiumStartAt !== null) return
    ;(this.phoneVisual ??= new PhoneVisualSync(this.ctx)).update(this.now, id => this.buildPhoneVisual(id), targets)
  }
  private buildPhoneVisual(_id: string): PhoneVisual | null {
    const q=this.logic.question;if(this.phase!=='show'||!q)return null
return {kind:'scatter',title:'哪邊比較多？',sides:[q.left,q.right].map(s=>({symbol:s.emoji,items:s.items.map(p=>({x:p.x,y:p.y,size:p.size,rotation:p.rot}))}))}
  }
  private logic!: WhichMoreLogic
  private engine!: three.PartyThreeEngine
  private stage!: three.ShowStageRefs
  private particles!: three.ParticleSystem
  private podium!: three.PodiumRig
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0

  private phase: Phase = 'wait'
  private phaseAt = 0
  private askAtMs = 0
  private podiumStartAt: number | null = null
  private podiumRanks: three.RankItem[] = []
  private timers: (() => void)[] = []

  private camPos = new THREE.Vector3(0, 7.2, 16.5)
  private camLook = new THREE.Vector3(0, 4.4, -2.5)
  private screenDirty = true
  private lastScreenDrawAt = -1

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new WhichMoreLogic(
      this.ctx.players.map((p) => p.id),
      makeQuestions(this.ctx.random, this.ctx.options?.questions ?? QUESTIONS),
    )

    // 1. 建立 Three.js 3D 引擎（夜空綜藝棚色調）
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x1e1b4b,
      skyBottom: 0x312e81,
      fogColor: 0x1e1b4b,
      fogNear: 48,
      fogFar: 135,
      fov: 44,
    })

    // 2. 建立 3D 綜藝攝影棚舞台（16:9 巨型 LED 大螢幕 + 1～8 隻動物與搶答台）
    this.stage = three.buildShowStage(this.ctx.players, { buzzers: true,
      floorColor: 0x2e236c,
      wallColor: 0x1a1348,
      screenW: 14.4,
      screenH: 8.1,
    })
    this.engine.scene.add(this.stage.root)

    // 3. 3D 粒子系統（答對星光、頒獎彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 3D 頒獎台（置於偏遠區域，賽後切換鏡頭）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 5. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始預覽鏡頭
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
    this.renderScreen(0)

    // 賽前倒數期間預覽動畫與推軌運鏡
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.stage.updateAmbient(dt, this.preTime)
      this.stage.chars.forEach((ch) => ch.update(dt))
      this.updateIntroCamera(dt)
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    this.ctx.audio.startBgm(138)
    this.nextQuestion()
  }

  private setPhase(p: Phase) {
    this.phase = p
    this.phaseAt = this.ctx.gameTime()
    this.screenDirty = true
  }

  private clearTimers() {
    this.timers.forEach((t) => t())
    this.timers = []
  }

  private resetDesksAndChars() {
    this.ctx.players.forEach((p) => {
      const ch = this.stage.chars.get(p.id)
      if (ch) ch.setAnimation('idle', 1)
      const light = this.stage.deskLights.get(p.id)
      if (light) {
        light.emissive.set(p.hex)
        light.emissiveIntensity = 0.45
      }
    })
  }

  private nextQuestion() {
    if (!this.logic.begin()) return this.enterPodium()
    const q = this.logic.question!
    this.setPhase('show')
    this.askAtMs = this.ctx.now()
    this.resetDesksAndChars()
    this.ctx.audio.whoosh()

    this.ctx.sendToPlayers({
      phoneVisual: this.buildPhoneVisual(''),
      prompt: `第 ${this.logic.index + 1} 題：哪邊比較多？`,
      buttons: q.choices.map((c) => ({ id: c, label: CHOICE_LABEL[c], color: CHOICE_COLOR[c] })),
      columns: q.choices.length,
      locked: false,
    })

    this.timers.push(
      this.ctx.after(SHOW_SEC, () => {
        if (this.phase !== 'show') return
        this.setPhase('cover')
        this.ctx.sendToPlayers({phoneVisual:null})
        this.ctx.audio.tick()
      }),
      this.ctx.after(ANSWER_SEC, () => this.reveal()),
    )
  }

  private reveal() {
    if (this.phase !== 'show' && this.phase !== 'cover') return
    this.clearTimers()
    this.logic.close()
    this.setPhase('reveal')

    const q = this.logic.question!
    const ans = CHOICE_LABEL[q.answer]
    let anyCorrect = false

    this.ctx.players.forEach((p) => {
      const a = this.logic.answers.get(p.id)
      const correct = Boolean(a && a.points > 0)
      if (correct) anyCorrect = true

      const prompt = !a ? `沒作答，答案是「${ans}」` : correct ? `答對！+${a!.points}` : `答錯，答案是「${ans}」`
      this.ctx.sendToPlayers({ prompt, locked: true, score: `總分 ${this.logic.totals.get(p.id)}` }, [p.id])

      const ch = this.stage.chars.get(p.id)
      const light = this.stage.deskLights.get(p.id)
      if (correct) {
        ch?.setAnimation('victory', 1.25)
        if (light) {
          light.emissive.setHex(0x22c55e)
          light.emissiveIntensity = 1.5
        }
        if (ch) {
          this.particles.spawnSparks(ch.root.position.x, ch.root.position.y + 1.9, ch.root.position.z, 0xfacc15, 14)
        }
      } else {
        ch?.setAnimation('lose', 1.1)
        if (light) {
          light.emissive.setHex(0xef4444)
          light.emissiveIntensity = 1.2
        }
      }
    })

    if (anyCorrect) {
      this.ctx.audio.success()
      this.ctx.audio.score()
    } else {
      this.ctx.audio.fail()
    }

    this.timers.push(
      this.ctx.after(REVEAL_SEC, () => {
        if (this.phase !== 'reveal') return
        if (this.logic.finished) this.enterPodium()
        else this.nextQuestion()
      }),
    )
  }

  private enterPodium() {
    if (this.phase === 'podium' || this.phase === 'done') return
    this.clearTimers()
    this.logic.close()
    this.phase = 'podium'
    this.podiumStartAt = this.now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！看大螢幕頒獎！', buttons: [], locked: true })

    this.podiumRanks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
    this.podium.placeCharacters(this.podiumRanks, this.stage.chars, this.particles)
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press' || (this.phase !== 'show' && this.phase !== 'cover')) return
    const choice = String(input.inputData?.id) as Choice
    const elapsed = this.ctx.inputTime(input) - this.askAtMs
    if (!this.logic.answer(input.playerId, choice, elapsed)) return

    this.screenDirty = true
    this.ctx.audio.beep(540, 0.055, 'triangle', 0.06)

    // 搶答回饋：動物做出按鈴動作 + 搶答台亮琥珀燈
    const ch = this.stage.chars.get(input.playerId)
    if (ch) {
      ch.setAnimation('attack', 1.5)
      this.particles.spawnSparks(ch.root.position.x, ch.root.position.y + 1.2, ch.root.position.z + 0.8, 0x38bdf8, 5)
    }
    const light = this.stage.deskLights.get(input.playerId)
    if (light) {
      light.emissive.setHex(0xfacc15)
      light.emissiveIntensity = 1.1
    }

    this.ctx.sendToPlayers({ prompt: `你選了「${CHOICE_LABEL[choice]}」，等待公布…`, locked: true }, [input.playerId])
    if (this.logic.allAnswered()) this.reveal()
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.started && this.phase !== 'podium' && this.phase !== 'done' && now >= this.ctx.duration) {
      this.enterPodium()
    }

    if (this.phase === 'podium' && this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.stage.updateAmbient(safeDt, now)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.stage.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.phase = 'done'
        this.ctx.end()
      }
    } else if (this.phase !== 'done') {
      this.stage.updateAmbient(safeDt, now)
      this.stage.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      this.updateStageCamera(safeDt, now)

      // show / cover 階段需要持續更新倒數條與脈動，reveal 或狀態變動時重繪大螢幕
      if (this.screenDirty || this.phase === 'show' || this.phase === 'cover' || now - this.lastScreenDrawAt > 0.1) {
        this.renderScreen(now)
        this.screenDirty = false
        this.lastScreenDrawAt = now
      }
    }

    this.engine.render()
    this.renderHud()
    this.syncPhoneVisual()
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.2)
    const ease = 1 - Math.pow(1 - p, 3)
    const startPos = new THREE.Vector3(0, 8.2, 18.2)
    const readyPos = new THREE.Vector3(0, 5.2, 13.8)
    this.camPos.lerpVectors(startPos, readyPos, ease)
    this.camLook.set(0, 4.35, -2.5)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 7 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updateStageCamera(dt: number, t: number) {
    const isReveal = this.phase === 'reveal'
    const swayX = Math.sin(t * 0.45) * 0.35
    const desiredPos = new THREE.Vector3(swayX, isReveal ? 4.95 : 5.2, isReveal ? 12.9 : 13.8)
    const desiredLook = new THREE.Vector3(0, isReveal ? 4.15 : 4.35, -2.5)
    const k = Math.min(1, dt * 4.5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private drawScreenSide(
    g: CanvasRenderingContext2D,
    side: Side,
    key: 'left' | 'right',
    covered: boolean,
    win: boolean,
    t: number,
  ) {
    const a = SCREEN_AREAS[key]
    if (win) {
      g.save()
      g.shadowColor = '#22c55e'
      g.shadowBlur = 24
      draw.roundRect(g, a.x, a.y, a.w, a.h, 30, a.bg, '#22c55e', 12)
      g.restore()
    } else {
      draw.roundRect(g, a.x, a.y, a.w, a.h, 30, a.bg, a.edge, 6)
    }

    if (covered) {
      draw.roundRect(g, a.x + 8, a.y + 8, a.w - 16, a.h - 16, 24, '#5a189a')
      for (let i = 0; i < 6; i++) {
        draw.roundRect(g, a.x + 28 + i * 94, a.y + 8, 40, a.h - 16, 0, 'rgba(255,255,255,0.06)')
      }
      const pulse = 1 + Math.sin(t * 6) * 0.06
      g.save()
      g.translate(a.x + a.w / 2, a.y + a.h / 2)
      g.scale(pulse, pulse)
      draw.text(g, '？', 0, 0, 190, 'rgba(255,255,255,0.88)')
      g.restore()
      return
    }

    const pad = 48
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    for (const it of side.items) {
      g.save()
      g.translate(a.x + pad + it.x * (a.w - pad * 2), a.y + pad + it.y * (a.h - pad * 2))
      g.rotate(it.rot)
      g.font = `${Math.round(58 * it.size)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
      g.fillText(side.emoji, 0, 0)
      g.restore()
    }
  }

  private renderScreen(t: number) {
    const g = this.stage.screenCtx
    if (!g) return
    const W = 1280
    const H = 720

    // LED 大螢幕深色高對比背景
    const grad = g.createLinearGradient(0, 0, 0, H)
    grad.addColorStop(0, '#1e1b4b')
    grad.addColorStop(1, '#312e81')
    g.fillStyle = grad
    g.fillRect(0, 0, W, H)

    // 細微裝飾光點
    g.fillStyle = 'rgba(255,255,255,0.05)'
    for (let i = 0; i < 16; i++) {
      g.fillRect(i * 80, 0, 2, H)
    }

    const q = this.logic.question
    if (!q) {
      // 賽前待命開場畫面
      draw.roundRect(g, 140, 140, 1000, 440, 44, 'rgba(15,23,42,0.72)', '#facc15', 8)
      draw.text(g, '👀 哪邊比較多？', W / 2, 290, 88, '#facc15')
      draw.text(g, `左右兩區只顯示 ${realSeconds(SHOW_SEC, this.ctx.timeScale)} 秒就會蓋牌！`, W / 2, 405, 40, '#e2e8f0')
      draw.text(g, '小心大顆又鬆散的視覺陷阱・答對越快越高分！', W / 2, 475, 34, '#7dd3fc')
      this.stage.screenTex.needsUpdate = true
      return
    }

    // 頂部題號膠囊
    draw.roundRect(g, 34, 16, 220, 52, 26, 'rgba(15,23,42,0.85)', '#facc15', 3)
    draw.text(g, `第 ${Math.max(0, this.logic.index) + 1} / ${this.logic.questions.length} 題`, 144, 43, 28, '#fde047')

    // 右上作答進度膠囊
    const answered = this.logic.answers.size
    const totalP = this.ctx.players.length
    draw.roundRect(g, W - 254, 16, 220, 52, 26, 'rgba(15,23,42,0.85)', '#38bdf8', 3)
    draw.text(g, `已作答 ${answered} / ${totalP}`, W - 144, 43, 26, '#e0f2fe')

    // 中央狀態指示
    if (this.phase === 'show') {
      const left = Math.max(0, SHOW_SEC - (t - this.phaseAt))
      const ratio = Math.max(0, Math.min(1, left / SHOW_SEC))
      draw.text(g, '👀 快記住！', W / 2, 26, 26, '#fde047')
      draw.roundRect(g, 420, 48, 440, 20, 10, 'rgba(255,255,255,0.18)')
      draw.roundRect(g, 420, 48, Math.max(20, 440 * ratio), 20, 10, ratio < 0.3 ? '#ff4d6d' : '#ff9f1c')
    } else if (this.phase === 'cover') {
      draw.roundRect(g, 360, 16, 560, 52, 26, '#7c3aed', '#facc15', 3)
      draw.text(g, '🙈 蓋起來了！快在手機作答！', W / 2, 43, 28, '#fef08a')
    } else {
      draw.roundRect(g, 370, 16, 540, 52, 26, '#15803d', '#86efac', 3)
      draw.text(g, `🎉 正解：${CHOICE_LABEL[q.answer]}`, W / 2, 43, 30, '#ffffff')
    }

    const isReveal = this.phase === 'reveal' || this.phase === 'podium' || this.phase === 'done'
    const covered = this.phase === 'cover'
    const leftWin = isReveal && q.answer !== 'right'
    const rightWin = isReveal && q.answer !== 'left'

    this.drawScreenSide(g, q.left, 'left', covered, leftWin, t)
    this.drawScreenSide(g, q.right, 'right', covered, rightWin, t)

    // 中央 VS / ＝ 圓形徽章
    draw.roundRect(g, 594, 338, 92, 92, 46, '#ffd23f', '#ffffff', 5)
    draw.text(g, isReveal && q.answer === 'same' ? '＝' : 'VS', 640, 385, 36, '#5a189a')

    // 揭曉實際數量與皇冠高亮
    if (isReveal) {
      const drawCountBadge = (area: typeof SCREEN_AREAS.left, count: number, color: string, win: boolean) => {
        const bx = area.x + area.w / 2 - 115
        const by = area.y + 18
        draw.roundRect(g, bx, by, 230, 74, 37, win ? '#16a34a' : color, win ? '#fde047' : '#ffffff', win ? 6 : 4)
        draw.text(g, win ? `👑 ${count} 個` : `${count} 個`, area.x + area.w / 2, by + 38, 40, '#ffffff')
      }
      drawCountBadge(SCREEN_AREAS.left, q.left.count, '#ff4d6d', leftWin)
      drawCountBadge(SCREEN_AREAS.right, q.right.count, '#3a86ff', rightWin)
    }

    this.stage.screenTex.needsUpdate = true
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.phase === 'podium' || this.phase === 'done') {
      three.drawPodiumHud(g, '哪邊比較多・頒獎典禮', this.ctx.players, this.podiumRanks, width, height)
      return
    }

    // 頂部總遊戲倒數條
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

    // 底部即時排名膠囊條（顯示總分與本題狀態）
    const stats: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const total = this.logic.totals.get(p.id) ?? 0
      const a = this.logic.answers.get(p.id)
      if (this.phase === 'reveal' && a) {
        stats[p.id] = a.points > 0 ? `${total}分 (+${a.points})` : `${total}分 ✖`
      } else if ((this.phase === 'show' || this.phase === 'cover') && a) {
        stats[p.id] = `${total}分 ✅`
      } else {
        stats[p.id] = `${total} 分`
      }
    })
    const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), stats)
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
  gameId: '051-which-more',
  thumbnail: '👀',
  instructions: [
    '3D 綜藝大螢幕左右兩邊各有一堆東西，只給你看 2.5 秒就蓋起來！',
    '用手機選「左邊多」或「右邊多」，偶爾會多一個「一樣多」',
    '小心：東西小、擠在一起的那邊不一定比較少！答對越快分數越高（100～40 分）；共 10 題',
  ],
  controller: { type: 'multi-button', buttons: [], columns: 2 },
  scoring: { unit: '分' },
  create: (ctx) => new WhichMore(ctx),
})
