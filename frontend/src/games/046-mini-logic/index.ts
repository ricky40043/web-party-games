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
import { answerSec, makePuzzle, MiniLogicLogic, QUESTIONS, REVEAL_SEC, SIZES, type Puzzle } from './logic'

const NUM_COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#f59e0b', '#a855f7']
const digits = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
const ruleText = (n: number) => `都要有 ${digits(n).join('、')} 各一個`
const PODIUM_SEC = 5.5

const PREVIEW_PUZZLE: Puzzle = {
  size: 3,
  solution: [
    [1, 2, 3],
    [2, 3, 1],
    [3, 1, 2],
  ],
  board: [
    [1, 2, 3],
    [2, 0, 1],
    [3, 1, 2],
  ],
  ask: { r: 1, c: 1 },
  answer: 3,
}

type Phase = 'wait' | 'ask' | 'reveal' | 'podium' | 'done'

class MiniLogic implements MiniGame {
  private phoneVisual?: PhoneVisualSync
  private syncPhoneVisual(targets?: string[]) {
    if (!this.started || this.podiumStartAt !== null) return
    ;(this.phoneVisual ??= new PhoneVisualSync(this.ctx)).update(this.now, id => this.buildPhoneVisual(id), targets)
  }
  private buildPhoneVisual(_id: string): PhoneVisual | null {
    const q=this.logic.puzzle;if(this.phase!=='ask'||!q)return null
return {kind:'grid',title:`每列每欄各有 ${digits(q.size).join('、')}`,rows:q.size,cols:q.size,cells:q.board.flatMap((row,r)=>row.map((n,c)=>({text:n?String(n):r===q.ask.r&&c===q.ask.c?'？':'',color:n?NUM_COLORS[n-1]:'#334155',selected:r===q.ask.r&&c===q.ask.c})))}
  }
  private logic!: MiniLogicLogic
  private engine!: three.PartyThreeEngine
  private stage!: three.ShowStageRefs
  private podium!: three.PodiumRig
  private particles!: three.ParticleSystem
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0

  private phase: Phase = 'wait'
  private phaseAt = 0
  private podiumStartAt: number | null = null
  private closeTimer: (() => void) | null = null
  private nextTimer: (() => void) | null = null

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private baseCamZ = 15.2

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new MiniLogicLogic(this.ctx.players.map((p) => p.id), this.ctx.options?.questionCount ?? QUESTIONS)

    // 1. 建立 Three.js Low Poly 綜藝攝影棚引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x1e1b4b,
      skyBottom: 0x312e81,
      fogColor: 0x1e1b4b,
      fogNear: 55,
      fogFar: 165,
      fov: 44,
    })

    // 2. 建立 3D 綜藝答題舞台（前排 1～8 隻動物 + 專屬發光搶答台 + 巨型 LED 大螢幕）
    this.stage = three.buildShowStage(this.ctx.players, { buzzers: true,
      floorColor: 0x2e236c,
      wallColor: 0x1e1650,
      screenW: 13.8,
      screenH: 7.6,
    })
    this.engine.scene.add(this.stage.root)

    // 舞台聚光補燈（讓前排選手與搶答台更具立體層次）
    const spotWarm = new THREE.PointLight(0xfef08a, 1.4, 28)
    spotWarm.position.set(0, 9.5, 6.5)
    this.stage.root.add(spotWarm)

    // 3. 建立賽後 3D 頒獎台（置於遠方區域，賽後切換鏡頭）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 4. 3D 粒子系統（答對星光、頒獎彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 5. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 依人數動態調整鏡頭距離，確保 1～8 人與大螢幕完整清晰入鏡
    const n = this.ctx.players.length
    this.baseCamZ = n <= 4 ? 14.6 : n <= 6 ? 15.4 : 16.2
    this.camPos.set(0, 4.9, this.baseCamZ + 1.8)
    this.camLook.set(0, 4.1, -2.2)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 先畫初始 LED 大螢幕
    this.renderScreen(0)

    // 賽前預覽動畫（倒數期間呼吸動畫與輕柔運鏡）
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.stage.updateAmbient(dt, this.preTime)
      this.stage.chars.forEach((ch) => ch.update(dt))
      this.updateStageCamera(dt, this.preTime, true)
      this.renderScreen(this.preTime)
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

  private resetStageForQuestion() {
    this.ctx.players.forEach((pl) => {
      const ch = this.stage.chars.get(pl.id)
      ch?.setAnimation('idle', 1)
      const light = this.stage.deskLights.get(pl.id)
      if (light) {
        light.color.setHex(0xffffff)
        light.emissive.set(pl.hex)
        light.emissiveIntensity = 0.45
      }
    })
  }

  private nextQuestion() {
    if (this.phase === 'podium' || this.phase === 'done') return
    const q = this.logic.index + 1
    const puzzle = makePuzzle(q, this.ctx.random)
    const size = puzzle.size
    this.logic.begin(puzzle, this.ctx.now())
    this.setPhase('ask')
    this.resetStageForQuestion()
    this.ctx.audio.whoosh()
    this.ctx.sendToPlayers({
      phoneVisual: this.buildPhoneVisual(''),
      prompt: `第 ${q + 1} 題（${size}×${size}）：「?」要填幾？`,
      buttons: digits(size).map((v, i) => ({ id: String(v), label: String(v), color: NUM_COLORS[i] })),
      columns: size,
      locked: false,
    })
    this.closeTimer = this.ctx.after(answerSec(size), () => this.reveal())
  }

  private reveal() {
    if (this.phase !== 'ask') return
    this.closeTimer?.()
    this.closeTimer = null
    this.logic.close()
    this.setPhase('reveal')
    this.ctx.sendToPlayers({phoneVisual:null})

    const p = this.logic.puzzle!
    const anyRight = [...this.logic.answers.values()].some((a) => a.correct)
    if (anyRight) {
      this.ctx.audio.success()
      this.ctx.audio.score()
    } else {
      this.ctx.audio.fail()
    }

    // 依每位玩家作答結果切換搶答台燈色、角色動畫與 3D 星光粒子
    this.ctx.players.forEach((pl) => {
      const a = this.logic.answers.get(pl.id)
      const ch = this.stage.chars.get(pl.id)
      const light = this.stage.deskLights.get(pl.id)
      const prompt = !a ? `沒作答，答案是 ${p.answer}` : a.correct ? `答對！+${a.points}` : `答錯，答案是 ${p.answer}`
      this.ctx.sendToPlayers({ prompt, locked: true, score: `總分 ${this.logic.totals.get(pl.id)}` }, [pl.id])

      if (a?.correct) {
        if (light) {
          light.color.setHex(0x86efac)
          light.emissive.setHex(0x22c55e)
          light.emissiveIntensity = 1.55
        }
        ch?.setAnimation('victory', 1.15)
        if (ch) {
          const pos = ch.root.position
          this.particles.spawnSparks(pos.x, 2.35, pos.z, 0xfacc15, 16)
          if (a.points >= 100) {
            this.particles.spawnConfetti(pos.x, 2.8, pos.z, 18)
          }
        }
      } else {
        if (light) {
          light.color.setHex(0xfca5a5)
          light.emissive.setHex(0xef4444)
          light.emissiveIntensity = 1.15
        }
        ch?.setAnimation('lose', 1)
      }
    })

    this.nextTimer = this.ctx.after(REVEAL_SEC, () => {
      if (this.phase !== 'reveal') return
      if (this.logic.finished) this.enterPodium()
      else this.nextQuestion()
    })
  }

  private enterPodium() {
    if (this.phase === 'podium' || this.phase === 'done') return
    this.closeTimer?.()
    this.closeTimer = null
    this.nextTimer?.()
    this.nextTimer = null
    this.logic.close()

    this.setPhase('podium')
    this.podiumStartAt = this.now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 結束！看大螢幕頒獎典禮！', buttons: [], locked: true })

    const ranks = this.getRanks()
    this.podium.placeCharacters(ranks, this.stage.chars, this.particles)
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press' || this.phase !== 'ask') return
    const value = Number(input.inputData?.id)
    const res = this.logic.answer(input.playerId, value, this.ctx.inputTime(input))
    if (res === 'ignored') return

    const ch = this.stage.chars.get(input.playerId)
    const light = this.stage.deskLights.get(input.playerId)

    if (res === 'wrong') {
      this.ctx.audio.fail()
      this.ctx.sendToPlayers({ prompt: `你選了 ${value}…答錯了，這題鎖住`, locked: true }, [input.playerId])
      if (light) {
        light.color.setHex(0xfca5a5)
        light.emissive.setHex(0xef4444)
        light.emissiveIntensity = 1.35
      }
      ch?.setAnimation('lose', 1)
    } else {
      this.ctx.audio.tick()
      this.ctx.sendToPlayers({ prompt: `你選了 ${value}，等待公布…`, locked: true }, [input.playerId])
      if (light) {
        light.color.setHex(0xfef08a)
        light.emissive.setHex(0xfacc15)
        light.emissiveIntensity = 1.1
      }
      ch?.setAnimation('jump', 1.1)
    }
    if (this.logic.allAnswered()) this.reveal()
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.started && now >= this.ctx.duration && this.phase !== 'podium' && this.phase !== 'done') {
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
      this.updateStageCamera(safeDt, now, false)
      this.renderScreen(now)
    }

    this.engine.render()
    this.renderHud()
    this.syncPhoneVisual()
  }

  private updateStageCamera(dt: number, t: number, isPreview: boolean) {
    const swayX = isPreview ? Math.sin(t * 0.7) * 1.15 : Math.sin(t * 0.45) * 0.35
    const zoomAdjust = this.phase === 'reveal' ? -0.65 : isPreview ? 0.8 : 0
    const desiredPos = new THREE.Vector3(swayX, 4.85, this.baseCamZ + zoomAdjust)
    const desiredLook = new THREE.Vector3(swayX * 0.2, 4.05, -2.2)

    const k = Math.min(1, dt * 4.5 + (dt === 0 ? 1 : 0))
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private getRanks(): three.RankItem[] {
    const scores = this.logic.scores()
    const stats: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const total = scores[p.id] ?? 0
      if (this.phase === 'podium' || this.phase === 'done') {
        stats[p.id] = `${total} 分（${this.logic.correct.get(p.id) ?? 0}/${this.logic.questionCount}）`
      } else {
        const a = this.logic.answers.get(p.id)
        if (this.phase === 'ask') {
          stats[p.id] = `${total}分 ${a ? '✓' : '…'}`
        } else if (this.phase === 'reveal') {
          stats[p.id] = a?.correct ? `${total}分 +${a.points}` : `${total} 分`
        } else {
          stats[p.id] = `${total} 分`
        }
      }
    })
    return three.rankByScores(this.ctx.players, scores, stats)
  }

  // ---------- 3D LED 大螢幕繪製 (1280×720) ----------

  private renderScreen(t: number) {
    const g = this.stage.screenCtx
    if (!g) return
    const W = 1280
    const H = 720

    // 背景深藍紫漸層 + 舞台光網
    const grad = g.createLinearGradient(0, 0, W, H)
    grad.addColorStop(0, '#1e1b4b')
    grad.addColorStop(0.5, '#2e1065')
    grad.addColorStop(1, '#172554')
    g.fillStyle = grad
    g.fillRect(0, 0, W, H)

    g.save()
    g.strokeStyle = 'rgba(255,255,255,0.05)'
    g.lineWidth = 2
    for (let x = 0; x <= W; x += 64) {
      g.beginPath()
      g.moveTo(x, 0)
      g.lineTo(x, H)
      g.stroke()
    }
    for (let y = 0; y <= H; y += 64) {
      g.beginPath()
      g.moveTo(0, y)
      g.lineTo(W, y)
      g.stroke()
    }
    g.restore()

    const puzzle = this.logic.puzzle ?? PREVIEW_PUZZLE
    const isReveal = this.phase === 'reveal' || this.phase === 'podium' || this.phase === 'done'

    // 左側：3×3 數字邏輯方格
    this.drawScreenGrid(g, puzzle, isReveal, t)

    // 右側：題號、規則與狀態面板
    this.drawScreenPanel(g, puzzle, isReveal)

    this.stage.screenTex.needsUpdate = true
  }

  private drawScreenGrid(g: CanvasRenderingContext2D, p: Puzzle, reveal: boolean, t: number) {
    const n = p.size
    const size = 516
    const cell = size / n
    const gx = 68
    const gy = 102
    const font = cell * 0.6

    // 外發光背板
    draw.roundRect(g, gx - 24, gy - 24, size + 48, size + 48, 36, '#ffffff', '#facc15', 7)

    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const x = gx + c * cell
        const y = gy + r * cell
        const v = p.board[r][c]
        const isAsk = p.ask.r === r && p.ask.c === c

        if (isAsk) {
          const pulse = reveal ? 0 : Math.sin(t * 6.5) * 5
          const fill = reveal ? '#22c55e' : '#ffd23f'
          const stroke = reveal ? '#86efac' : '#f97316'
          draw.roundRect(
            g,
            x + 10 - pulse,
            y + 10 - pulse,
            cell - 20 + pulse * 2,
            cell - 20 + pulse * 2,
            cell / 7,
            fill,
            stroke,
            7,
          )
          draw.text(
            g,
            reveal ? String(p.answer) : '?',
            x + cell / 2,
            y + cell / 2 + 5,
            font * 1.04,
            reveal ? '#ffffff' : '#7c2d12',
            'center',
            900,
          )
        } else if (v === 0) {
          draw.roundRect(g, x + 8, y + 8, cell - 16, cell - 16, cell / 7, '#e2e8f0', '#cbd5e1', 4)
          if (reveal) {
            draw.text(g, String(p.solution[r][c]), x + cell / 2, y + cell / 2 + 5, font * 0.92, '#94a3b8', 'center', 900)
          }
        } else {
          draw.roundRect(g, x + 8, y + 8, cell - 16, cell - 16, cell / 7, '#f1f5f9')
          draw.text(g, String(v), x + cell / 2, y + cell / 2 + 5, font, NUM_COLORS[v - 1], 'center', 900)
        }
      }
    }

    // 清晰九宮格線
    g.save()
    g.strokeStyle = '#312e81'
    g.lineWidth = 4
    for (let i = 1; i < n; i++) {
      g.beginPath()
      g.moveTo(gx + i * cell, gy + 8)
      g.lineTo(gx + i * cell, gy + size - 8)
      g.moveTo(gx + 8, gy + i * cell)
      g.lineTo(gx + size - 8, gy + i * cell)
      g.stroke()
    }
    g.restore()
  }

  private drawScreenPanel(g: CanvasRenderingContext2D, p: Puzzle, reveal: boolean) {
    const px = 648
    const pw = 572
    const cx = px + pw / 2

    draw.roundRect(g, px, 64, pw, 592, 34, 'rgba(15, 23, 42, 0.72)', 'rgba(250, 204, 21, 0.45)', 4)

    // 題號膠囊
    const num = Math.min(this.logic.questionCount, Math.max(0, this.logic.index) + 1)
    draw.roundRect(g, cx - 135, 88, 270, 48, 24, '#4338ca', '#a5b4fc', 3)
    draw.text(
      g,
      this.phase === 'wait' ? '準備開賽！' : `第 ${num} / ${this.logic.questionCount} 題`,
      cx,
      113,
      28,
      '#fde047',
      'center',
      900,
    )

    // 主標題與規則
    draw.text(g, '🧩 數字小方塊', cx, 188, 52, '#ffffff', 'center', 900)
    draw.roundRect(g, px + 36, 232, pw - 72, 110, 22, 'rgba(255, 255, 255, 0.08)')
    draw.text(g, '每一列、每一欄', cx, 268, 32, '#e0e7ff', 'center', 700)
    draw.text(g, ruleText(p.size), cx, 312, p.size > 4 ? 30 : 34, '#fde047', 'center', 900)

    if (this.phase === 'ask') {
      draw.text(g, '「?」要填幾？用手機作答！', cx, 390, 34, '#fb923c', 'center', 900)

      // 1～N 選項提示徽章
      const step = Math.min(145, (pw - 80) / p.size)
      for (let i = 0; i < p.size; i++) {
        const bx = cx + (i - (p.size - 1) / 2) * step
        draw.roundRect(g, bx - 44, 428, 88, 78, 20, NUM_COLORS[i], '#ffffff', 4)
        draw.text(g, String(i + 1), bx, 469, 48, '#ffffff', 'center', 900)
      }

      // 本題剩餘時間條
      const limit = answerSec(p.size)
      const left = Math.max(0, limit - (this.now - this.phaseAt))
      const ratio = Math.max(0, Math.min(1, left / limit))
      const barX = px + 48
      const barW = pw - 96
      draw.roundRect(g, barX, 534, barW, 24, 12, 'rgba(255,255,255,0.16)')
      draw.roundRect(g, barX, 534, Math.max(24, barW * ratio), 24, 12, left < 3 ? '#ef4444' : '#22c55e')

      draw.text(
        g,
        `已作答 ${this.logic.answers.size} / ${this.ctx.players.length} 人`,
        cx,
        594,
        30,
        '#cbd5e1',
        'center',
        700,
      )
      draw.text(g, '越快答對分數越高，答錯 0 分', cx, 632, 22, '#94a3b8', 'center', 600)
    } else if (reveal) {
      const ansColor = NUM_COLORS[p.answer - 1]
      draw.roundRect(g, px + 56, 376, pw - 112, 136, 28, 'rgba(34, 197, 94, 0.22)', '#4ade80', 5)
      draw.text(g, `答案是 ${p.answer}！`, cx, 446, 74, '#4ade80', 'center', 900)

      // 顯示本題最快答對者或結束提示
      const fastest = [...this.logic.answers.entries()]
        .filter(([, a]) => a.correct)
        .sort((x, y) => x[1].atMs - y[1].atMs)[0]
      if (this.phase === 'podium' || this.phase === 'done') {
        draw.text(g, '🎉 全部完成！頒獎典禮！', cx, 578, 38, '#fde047', 'center', 900)
      } else if (fastest) {
        const winner = this.ctx.player(fastest[0])
        draw.roundRect(g, px + 68, 540, pw - 136, 68, 20, ansColor)
        const points = fastest[1].points
        const line = draw.fitNameLine(draw.canvasMeasure(g, 900), winner?.name ?? '', (n) => `⚡ 最快：${n} +${points}`, pw - 170, 32)
        draw.text(g, line.text, cx, 575, line.size, '#ffffff', 'center', 900)
      } else {
        draw.text(g, '😅 這題沒人答對，下題加油！', cx, 578, 30, '#fda4af', 'center', 800)
      }
    } else {
      draw.text(g, `${SIZES.map((n) => `${n}×${n}`).join(' → ')}，越來越難！`, cx, 420, 30, '#38bdf8', 'center', 900)
      for (let i = 0; i < 3; i++) {
        const bx = cx + (i - 1) * 145
        draw.roundRect(g, bx - 48, 476, 96, 78, 20, NUM_COLORS[i], '#ffffff', 4)
        draw.text(g, String(i + 1), bx, 517, 48, '#ffffff', 'center', 900)
      }
      draw.text(g, '越快答對分數越高！', cx, 604, 28, '#cbd5e1', 'center', 700)
    }
  }

  // ---------- 透明 2D HUD 疊加層 ----------

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.getRanks()

    if (this.phase === 'podium' || this.phase === 'done') {
      three.drawPodiumHud(g, '數字小方塊頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 頂部總時間條
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

    // 左上題號膠囊
    const num = Math.min(this.logic.questionCount, Math.max(0, this.logic.index) + 1)
    draw.roundRect(g, 40, 26, 260, 50, 25, 'rgba(15, 23, 42, 0.78)', '#facc15', 3)
    draw.text(
      g,
      this.phase === 'wait' ? '🧩 準備中…' : `第 ${num} / ${this.logic.questionCount} 題`,
      170,
      52,
      26,
      '#fde047',
      'center',
      900,
    )

    // 底部緊湊即時排名膠囊條（2～8 人不重疊、不遮擋 3D 動物）
    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    if (this.started && this.phase !== 'podium' && this.phase !== 'done') {
      this.ctx.audio.resumeBgm()
    }
  }

  onPlayerReconnected(playerId: string) { this.syncPhoneVisual([playerId]) }

  onPlayerDisconnected() {
    // 離散作答，沒有連續狀態；斷線的人這題沒答就是 0 分，時間到照樣公布
  }

  getResult() {
    if (this.phase !== 'done') return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {
    this.destroyed = true
    this.closeTimer?.()
    this.closeTimer = null
    this.nextTimer?.()
    this.nextTimer = null
    this.ctx.audio.stopBgm()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '046-mini-logic',
  thumbnail: '🧩',
  instructions: [
    `共 ${QUESTIONS} 題，方格由 3×3 變大到 5×5：每一列、每一欄都要有 1～N 各一個`,
    '空格很多，要一步步推理出「?」那格是幾，在手機上按對應的數字',
    '答對依先後得 100 / 80 / 65… 分，答錯 0 分並鎖住',
  ],
  controller: { type: 'multi-button', buttons: [], columns: 3 },
  scoring: { unit: '分' },
  create: (ctx) => new MiniLogic(ctx),
})
