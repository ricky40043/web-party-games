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
import { ANSWER_MS, makeRound, MathSprintLogic, QUESTIONS, REVEAL_SEC, type Question } from './logic'

const OPTION_COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#ff9f1c']
const PODIUM_SEC = 5.5

type Phase = 'wait' | 'ask' | 'reveal' | 'podium' | 'done'

interface FloatingSym {
  group: THREE.Group
  baseY: number
  phase: number
  speed: number
}

/** 建立 Low Poly 3D 數學運算符號雕塑（+、−、×、=），裝飾攝影棚兩側 */
function buildMathDecor(): { group: THREE.Group; items: FloatingSym[] } {
  const group = new THREE.Group()
  const items: FloatingSym[] = []

  const mat = (color: number) =>
    new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.25,
      roughness: 0.35,
      metalness: 0.15,
      flatShading: true,
    })

  const makeBar = (w: number, h: number, d: number, color: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color))
    m.castShadow = true
    return m
  }

  // + （左上）
  const plus = new THREE.Group()
  plus.add(makeBar(1.3, 0.36, 0.36, 0xff4d6d))
  plus.add(makeBar(0.36, 1.3, 0.36, 0xff4d6d))
  plus.position.set(-8.9, 7.6, -3.2)
  group.add(plus)
  items.push({ group: plus, baseY: 7.6, phase: 0, speed: 1.4 })

  // × （右上）
  const times = new THREE.Group()
  const t1 = makeBar(1.35, 0.34, 0.34, 0x2ec27e)
  t1.rotation.z = Math.PI / 4
  const t2 = makeBar(1.35, 0.34, 0.34, 0x2ec27e)
  t2.rotation.z = -Math.PI / 4
  times.add(t1, t2)
  times.position.set(8.9, 7.6, -3.2)
  group.add(times)
  items.push({ group: times, baseY: 7.6, phase: 1.6, speed: 1.25 })

  // − （左下外側）
  const minus = new THREE.Group()
  minus.add(makeBar(1.25, 0.36, 0.36, 0x3a86ff))
  minus.position.set(-9.4, 4.2, -1.6)
  group.add(minus)
  items.push({ group: minus, baseY: 4.2, phase: 2.8, speed: 1.55 })

  // = （右下外側）
  const eq = new THREE.Group()
  const e1 = makeBar(1.2, 0.28, 0.32, 0xffd23f)
  e1.position.y = 0.26
  const e2 = makeBar(1.2, 0.28, 0.32, 0xffd23f)
  e2.position.y = -0.26
  eq.add(e1, e2)
  eq.position.set(9.4, 4.2, -1.6)
  group.add(eq)
  items.push({ group: eq, baseY: 4.2, phase: 4.1, speed: 1.35 })

  return { group, items }
}

class MathSprint implements MiniGame {
  private logic!: MathSprintLogic
  private round: Question[] = []
  private engine!: three.PartyThreeEngine
  private stage!: three.ShowStageRefs
  private particles!: three.ParticleSystem
  private podium!: three.PodiumRig
  private mathDecor: FloatingSym[] = []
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
  private finalRanks: three.RankItem[] = []

  private closeTimer: (() => void) | null = null
  private revealTimer: (() => void) | null = null
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new MathSprintLogic(this.ctx.players.map((p) => p.id))
    this.round = makeRound(this.ctx.random, this.ctx.options?.questions ?? QUESTIONS)

    // 1. 建立 Three.js 3D 綜藝攝影棚引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x1e1b4b,
      skyBottom: 0x312e81,
      fogColor: 0x1e1b4b,
      fogNear: 48,
      fogFar: 135,
      fov: 44,
    })

    // 2. 建立 3D 數學綜藝答題舞台（中央 LED 大螢幕 + 1~8 隻動物 + 專屬發光搶答台）
    this.stage = three.buildShowStage(this.ctx.players, { buzzers: true,
      floorColor: 0x2b1e66,
      wallColor: 0x1a1345,
      screenW: 13.8,
      screenH: 7.6,
    })
    this.engine.scene.add(this.stage.root)

    // 3. 數學主題 3D 漂浮立體符號裝飾
    const decor = buildMathDecor()
    this.engine.scene.add(decor.group)
    this.mathDecor = decor.items

    // 4. 3D 粒子系統與賽後 3D 頒獎台
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 5. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始鏡頭位置
    const baseZ = this.stageCamZ()
    this.camPos.set(0, 5.7, baseZ + 1.5)
    this.camLook.set(0, 4.2, -1.6)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    this.renderScreen(0)

    // 倒數階段（start 前）啟動預覽運鏡與動物呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.updateAmbient(dt, this.preTime)
      this.updateStageCamera(dt, this.preTime, true)
      this.stage.chars.forEach((ch) => ch.update(dt))
      this.renderScreen(this.preTime)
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

  private stageCamZ(): number {
    const n = this.ctx.players.length
    return 15.8 + Math.max(0, n - 4) * 0.42
  }

  private setPhase(p: Phase) {
    this.phase = p
    this.phaseAt = this.ctx.gameTime()
  }

  private resetStageLightsAndChars() {
    this.ctx.players.forEach((p) => {
      const ch = this.stage.chars.get(p.id)
      ch?.setAnimation('idle', 1)
      const light = this.stage.deskLights.get(p.id)
      if (light) {
        light.color.set(0xffffff)
        light.emissive.set(p.hex)
        light.emissiveIntensity = 0.4
      }
    })
  }

  private nextQuestion() {
    const q = this.round[this.logic.index + 1]
    if (!q) {
      this.enterPodium(this.now)
      return
    }
    this.logic.begin(q)
    this.askAtMs = this.ctx.now()
    this.setPhase('ask')
    this.resetStageLightsAndChars()
    this.ctx.audio.whoosh()
    this.ctx.sendToPlayers({
      prompt: `${q.text} = ?`,
      buttons: q.options.map((v, i) => ({ id: String(i), label: String(v), color: OPTION_COLORS[i] })),
      columns: 2,
      locked: false,
    })
    this.closeTimer?.()
    this.closeTimer = this.ctx.after(ANSWER_MS / 1000, () => this.reveal())
  }

  private reveal() {
    if (this.phase !== 'ask') return
    this.closeTimer?.()
    this.closeTimer = null
    this.logic.close()
    this.setPhase('reveal')
    const q = this.logic.question!
    const anyRight = [...this.logic.answers.values()].some((a) => a.correct)
    if (anyRight) {
      this.ctx.audio.success()
      this.ctx.audio.score()
    } else {
      this.ctx.audio.fail()
    }

    this.ctx.players.forEach((p) => {
      const a = this.logic.answers.get(p.id)
      const ch = this.stage.chars.get(p.id)
      const light = this.stage.deskLights.get(p.id)

      if (a?.correct) {
        ch?.setAnimation('victory', 1.2)
        if (light) {
          light.color.set(0x86efac)
          light.emissive.set(0x22c55e)
          light.emissiveIntensity = 1.45
        }
        if (ch) {
          const pos = ch.root.position
          this.particles.spawnSparks(pos.x, 2.2, pos.z, 0x4ade80, 10)
          this.particles.spawnConfetti(pos.x, 2.5, pos.z, 12)
        }
      } else if (a) {
        ch?.setAnimation('lose', 1.05)
        if (light) {
          light.color.set(0xfca5a5)
          light.emissive.set(0xef4444)
          light.emissiveIntensity = 1.35
        }
        if (ch) {
          const pos = ch.root.position
          this.particles.spawnSparks(pos.x, 1.6, pos.z, 0xef4444, 5)
        }
      } else {
        ch?.setAnimation('lose', 0.85)
        if (light) {
          light.color.set(0x64748b)
          light.emissive.set(0x334155)
          light.emissiveIntensity = 0.15
        }
      }

      const prompt = !a
        ? `沒作答，${q.text} = ${q.answer}`
        : a.correct
          ? `答對！+${a.points}`
          : `答錯，${q.text} = ${q.answer}`
      this.ctx.sendToPlayers({ prompt, locked: true, score: `總分 ${this.logic.totals.get(p.id)}` }, [p.id])
    })

    this.revealTimer?.()
    this.revealTimer = this.ctx.after(REVEAL_SEC, () => {
      if (this.phase !== 'reveal') return
      if (this.logic.finished) this.enterPodium(this.now)
      else this.nextQuestion()
    })
  }

  private enterPodium(now: number) {
    if (this.phase === 'podium' || this.phase === 'done') return
    this.closeTimer?.()
    this.closeTimer = null
    this.revealTimer?.()
    this.revealTimer = null
    this.logic.close()
    this.phase = 'podium'
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 衝刺結束！看大螢幕頒獎！', buttons: [], locked: true })

    const shortStats: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const pts = this.logic.totals.get(p.id) ?? 0
      const ok = this.logic.correct.get(p.id) ?? 0
      shortStats[p.id] = `${pts}分 (${ok}/${this.round.length})`
    })
    this.finalRanks = three.rankByScores(this.ctx.players, this.logic.scores(), shortStats)
    this.podium.placeCharacters(this.finalRanks, this.stage.chars, this.particles)
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press' || this.phase !== 'ask') return
    const choice = Number(input.inputData?.id)
    const res = this.logic.answer(input.playerId, choice, this.ctx.inputTime(input) - this.askAtMs)
    if (res === 'ignored') return

    this.ctx.audio.tick()
    // 作答鎖定回饋：搶答台亮起金白光 + 動物跳一下 + 星光
    const light = this.stage.deskLights.get(input.playerId)
    if (light) {
      light.color.set(0xfef08a)
      light.emissive.set(0xfacc15)
      light.emissiveIntensity = 1.25
    }
    const ch = this.stage.chars.get(input.playerId)
    if (ch) {
      ch.setAnimation('jump', 1.35)
      this.particles.spawnSparks(ch.root.position.x, 1.5, ch.root.position.z + 0.8, 0xfde047, 6)
    }

    const value = this.logic.question!.options[choice]
    this.ctx.sendToPlayers({ prompt: `你選了 ${value}，等待公布…`, locked: true }, [input.playerId])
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
      this.updateAmbient(safeDt, now)
      this.updateStageCamera(safeDt, now, !this.started)
      this.stage.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      this.renderScreen(now)
    }

    this.engine.render()
    this.renderHud()
  }

  private updateAmbient(dt: number, t: number) {
    this.stage.updateAmbient(dt, t)
    for (const item of this.mathDecor) {
      item.group.position.y = item.baseY + Math.sin(t * item.speed + item.phase) * 0.32
      item.group.rotation.y = Math.sin(t * 0.8 + item.phase) * 0.42
      item.group.rotation.z = Math.cos(t * 0.6 + item.phase) * 0.14
    }
  }

  private updateStageCamera(dt: number, t: number, intro: boolean) {
    const baseZ = this.stageCamZ()
    const revealZoom = this.phase === 'reveal' ? -0.9 : 0
    const swayX = intro ? Math.sin(t * 0.65) * 2.2 : Math.sin(t * 0.35) * 0.45
    const targetPos = new THREE.Vector3(
      swayX,
      intro ? 6.0 + Math.sin(t * 0.5) * 0.25 : 5.55,
      baseZ + (intro ? 1.0 : revealZoom),
    )
    const targetLook = new THREE.Vector3(0, 4.15, -1.8)
    this.camPos.lerp(targetPos, Math.min(1, dt * 4.5))
    this.camLook.lerp(targetLook, Math.min(1, dt * 5.0))
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  // ---------- 中央巨型 3D LED 大螢幕（1280×720） ----------

  private renderScreen(t: number) {
    const g = this.stage.screenCtx
    if (!g) return
    const W = 1280
    const H = 720

    // 綜藝深藍紫科技漸層底
    const bg = g.createLinearGradient(0, 0, 0, H)
    bg.addColorStop(0, '#1e1b4b')
    bg.addColorStop(0.55, '#312e81')
    bg.addColorStop(1, '#4c1d95')
    g.fillStyle = bg
    g.fillRect(0, 0, W, H)

    // 背景飄浮半透明運算符號
    const syms = ['+', '−', '×', '=', '÷']
    for (let i = 0; i < 14; i++) {
      const x = ((i * 193 + t * 28 * ((i % 3) + 1)) % (W + 120)) - 60
      const y = 80 + ((i * 117) % (H - 140))
      draw.text(g, syms[i % syms.length], x, y, 48 + (i % 3) * 18, 'rgba(255,255,255,0.1)', 'center', 900)
    }

    const q = this.logic.question
    if (!q) {
      // 倒數預覽畫面
      draw.roundRect(g, 160, 150, 960, 420, 44, 'rgba(15,23,42,0.72)', '#facc15', 6)
      draw.text(g, '➗ 算術衝刺 ✖️', W / 2, 285, 86, '#fde047', 'center', 900)
      draw.text(g, 'MATH SPRINT SHOW', W / 2, 370, 36, '#93c5fd', 'center', 800)
      draw.text(g, `共 ${this.round.length} 題・越快答對分數越高！`, W / 2, 465, 40, '#ffffff', 'center', 700)
      this.stage.screenTex.needsUpdate = true
      return
    }

    // 頂部題號與難度標籤
    const num = Math.min(this.round.length, Math.max(0, this.logic.index) + 1)
    draw.roundRect(g, 36, 26, 270, 56, 28, 'rgba(15,23,42,0.68)', 'rgba(255,255,255,0.28)', 3)
    draw.text(g, `第 ${num} / ${this.round.length} 題`, 171, 55, 32, '#ffffff', 'center', 900)

    draw.roundRect(g, W - 316, 26, 280, 56, 28, 'rgba(255,255,255,0.92)', '#f43f5e', 3)
    draw.text(g, `🔥 ${q.level}`, W - 176, 55, 30, '#be123c', 'center', 900)

    const reveal = this.phase !== 'ask'

    // 巨型題目白卡
    draw.roundRect(
      g,
      100,
      104,
      W - 200,
      248,
      40,
      '#ffffff',
      reveal ? '#22c55e' : 'rgba(250,204,21,0.85)',
      8,
    )
    const eq = reveal ? `${q.text} = ${q.answer}` : `${q.text} = ?`
    const eqSize = eq.length > 15 ? 96 : eq.length > 11 ? 116 : 136
    draw.text(g, eq, W / 2, 232, eqSize, reveal ? '#15803d' : '#1e1b4b', 'center', 900)

    // 每題 6 秒進度條
    if (!reveal) {
      const left = Math.max(0, ANSWER_MS / 1000 - (this.now - this.phaseAt))
      const ratio = left / (ANSWER_MS / 1000)
      draw.roundRect(g, 160, 372, W - 320, 26, 13, 'rgba(15,23,42,0.55)')
      draw.roundRect(
        g,
        160,
        372,
        Math.max(26, (W - 320) * ratio),
        26,
        13,
        left < 2 ? '#ef4444' : '#22c55e',
      )
    } else {
      const rightCount = [...this.logic.answers.values()].filter((a) => a.correct).length
      const banner = rightCount > 0 ? `🎉 正解揭曉！${rightCount} 位選手答對` : '😅 正解揭曉！這題沒人答對'
      draw.text(g, banner, W / 2, 386, 34, '#fde047', 'center', 900)
    }

    // 4 個彩色大選項卡
    const cardW = 264
    const cardH = 190
    const gap = 34
    const totalW = cardW * 4 + gap * 3
    const startX = (W - totalW) / 2
    const cardY = 424

    q.options.forEach((v, i) => {
      const x = startX + i * (cardW + gap)
      const dim = reveal && i !== q.answerIndex
      g.save()
      g.globalAlpha = dim ? 0.26 : 1
      draw.roundRect(
        g,
        x,
        cardY,
        cardW,
        cardH,
        30,
        OPTION_COLORS[i],
        reveal && !dim ? '#ffffff' : 'rgba(255,255,255,0.35)',
        reveal && !dim ? 9 : 4,
      )
      draw.text(g, String(v), x + cardW / 2, cardY + cardH / 2 + 4, 92, '#ffffff', 'center', 900)
      g.restore()
      if (reveal && !dim) {
        draw.text(g, '✅', x + cardW - 34, cardY + 34, 48, '#ffffff', 'center', 900)
      }
    })

    // 底部提示文字
    const footer =
      this.phase === 'ask'
        ? `已作答 ${this.logic.answers.size} / ${this.ctx.players.length}・越快答對分數越高`
        : this.phase === 'done' || this.phase === 'podium'
          ? '🎉 衝刺結束！'
          : '準備進入下一題…'
    draw.text(g, footer, W / 2, 668, 34, '#e2e8f0', 'center', 800)

    this.stage.screenTex.needsUpdate = true
  }

  // ---------- 透明 2D HUD ----------

  private renderHud() {
    const g = this.hud.g
    if (!g) return
    g.clearRect(0, 0, 1920, 1080)

    if (this.phase === 'podium' || this.phase === 'done') {
      three.drawPodiumHud(g, '算術衝刺 頒獎典禮', this.ctx.players, this.finalRanks)
      return
    }

    // 頂部總時間倒數條
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

    // 底部即時排名膠囊條（顯示分數與本題答題狀態）
    const stats: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const pts = this.logic.totals.get(p.id) ?? 0
      const a = this.logic.answers.get(p.id)
      let tag = ''
      if (this.phase === 'ask') tag = a ? ' ✅' : ''
      else if (this.phase === 'reveal') {
        if (!a) tag = ' 💤'
        else if (a.correct) tag = ` +${a.points}`
        else tag = ' ✖'
      }
      stats[p.id] = `${pts}分${tag}`
    })
    const liveRanks = three.rankByScores(this.ctx.players, this.logic.scores(), stats)
    three.drawHudRankBar(g, this.ctx.players, liveRanks)
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    this.ctx.audio.resumeBgm()
  }

  onPlayerDisconnected() {
    // 離散作答，沒有連續狀態；斷線的人沒答就是 0 分，6 秒到照樣公布
  }

  getResult() {
    if (this.phase !== 'done') return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {
    this.destroyed = true
    this.closeTimer?.()
    this.closeTimer = null
    this.revealTimer?.()
    this.revealTimer = null
    this.ctx.audio.stopBgm()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '048-math-sprint',
  thumbnail: '➗',
  instructions: [
    '大螢幕連續出心算題：加減、九九乘法、混合運算，越來越難！',
    '在手機 4 個選項中選出答案，每題 6 秒',
    `答對越快分數越高（100～40 分），答錯 0 分；共 ${QUESTIONS}（預設） 題`,
  ],
  controller: { type: 'multi-button', buttons: [], columns: 2 },
  scoring: { unit: '分' },
  create: (ctx) => new MathSprint(ctx),
})
