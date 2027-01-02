import { defineGame, draw, type Canvas2D, type ControllerState, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import {
  ASK_SEC,
  COLORS,
  DOTS_SEC,
  EstimateStage,
  GO_WINDOW,
  INPUT_SEC,
  MemoryStage,
  RANK_SEC,
  ReactionStage,
  ranks,
  SEQ_LEN,
  SHOW_SEC,
  STAGE_COUNT,
  STAGE_NAME,
  STAGE_SEC,
  STAGES,
  stageStart,
  SYMBOLS,
  TOTAL_SEC,
  TripleLogic,
  type FlowEvent,
} from './logic'
import { TripleScene } from './scene3d'

/** 每位玩家的手機訊息節流（同一人 ≥300ms 一次，期間的更新合併） */
class Outbox {
  private pending = new Map<string, ControllerState>()
  private lastAt = new Map<string, number>()
  constructor(private ctx: GameContext) {}
  queue(state: ControllerState, ids: string[]) {
    ids.forEach((id) => this.pending.set(id, { ...(this.pending.get(id) ?? {}), ...state }))
  }
  flush(nowMs: number) {
    this.pending.forEach((st, id) => {
      if (nowMs - (this.lastAt.get(id) ?? -1e9) < 300) return
      this.lastAt.set(id, nowMs)
      this.pending.delete(id)
      this.ctx.sendToPlayers(st, [id])
    })
  }
}

interface Pop {
  id: string
  text: string
  color: string
  at: number
}

const STAGE_ICON = ['⚡', '🧠', '🔢']
const STAGE_BG: [string, string][] = [
  ['#ffe29a', '#ff9a8b'],
  ['#a1c4fd', '#c2e9fb'],
  ['#d4fc79', '#96e6a1'],
]

class TripleChallenge implements MiniGame {
  private logic!: TripleLogic
  private c!: Canvas2D
  private scene?: TripleScene
  private now = 0
  private started = false
  private out!: Outbox
  private pops: Pop[] = []
  private ids: string[] = []

  constructor(private ctx: GameContext) {}

  initialize() {
    this.ids = this.ctx.players.map((p) => p.id)
    this.logic = new TripleLogic(this.ids, this.ctx.duration, this.ctx.random, this.ctx.options?.awardPercent)
    this.out = new Outbox(this.ctx)
    this.scene=new TripleScene(this.ctx)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents='none'
    if(this.scene.engine.renderer)this.scene.update(0,0,this.logic)
    this.render()
  }

  start() {
    this.started = true
    this.handle(this.logic.update(this.now))
  }

  /** 依目前關卡狀態把按鈕／鎖定／提示排進每個人的手機 */
  private syncControllers(withButtons: boolean) {
    const s = this.logic.stage
    if (!s || this.logic.phase !== 'stage') return
    const cols = s.kind === 'memory' ? 3 : 2
    for (const id of this.ids) {
      const st: ControllerState = { prompt: s.prompt(id), locked: !s.canPress(id) }
      if (withButtons) {
        st.buttons = s.buttons()
        st.columns = cols
      }
      this.out.queue(st, [id])
    }
  }

  private handle(events: FlowEvent[]) {
    for (const e of events) {
      if (e.type === 'stageStart') {
        this.ctx.audio.success()
        this.syncControllers(true)
      } else if (e.type === 'stageChanged') {
        const s = this.logic.stage
        if (s instanceof ReactionStage && s.phase === 'go') this.ctx.audio.beep(880, 0.08, 'square', 0.2)
        if (s instanceof MemoryStage && s.phase === 'input') this.ctx.audio.tick()
        if (s instanceof EstimateStage && s.phase === 'ask') this.ctx.audio.tick()
        // 估算關每題選項不同，要換按鈕
        this.syncControllers(s instanceof EstimateStage && s.phase === 'ask')
      } else if (e.type === 'stageEnd') {
        this.ctx.audio.whoosh()
        const r = ranks(this.logic.stagePoints[e.index])
        for (const id of this.ids) {
          this.out.queue(
            {
              prompt: `${STAGE_NAME[STAGES[e.index]]}第 ${r.get(id)} 名 +${e.awards.get(id) ?? 0}`,
              locked: true,
              score: `總分 ${this.logic.totals.get(id) ?? 0}`,
            },
            [id],
          )
        }
      } else if (e.type === 'done') {
        for (const id of this.ids) this.out.queue({ prompt: '三關結束！看大螢幕', buttons: [], locked: true }, [id])
      }
    }
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || input.inputType !== 'press') return
    const id = input.playerId
    const btn = String(input.inputData?.id ?? '')
    // 換算成「按下時」的遊戲時間（扣掉網路延遲，最多 0.5 秒）
    const lag = Math.min(0.5, Math.max(0, (this.ctx.now() - this.ctx.inputTime(input)) / 1000))
    const res = this.logic.press(id, btn, this.now - lag)
    if (res.kind === 'ignored') return
    if (res.kind === 'bad') this.ctx.audio.fail()
    else if (res.kind === 'good') this.ctx.audio.hit()
    else this.ctx.audio.beep(660, 0.05, 'sine', 0.12)
    const color = res.kind === 'bad' ? '#ff4d4d' : '#2ec27e'
    this.pops.push({ id, text: res.text, color, at: this.now })
    const s = this.logic.stage!
    this.out.queue({ prompt: s.prompt(id), locked: !s.canPress(id) }, [id])
    // 大家都按完可以提早進下一題
    this.handle(this.logic.update(this.now))
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started && !this.logic.over) {
      this.handle(this.logic.update(now))
      if (this.logic.over) this.ctx.end()
    }
    this.out.flush(this.ctx.now())
    this.pops = this.pops.filter((p) => now - p.at < 1.2)
    if(this.scene?.engine.renderer)this.scene.update(dt,now,this.logic)
    this.render()
  }

  // ---------------- 繪圖 ----------------

  private render() {
    const { g } = this.c
    const idx = Math.max(0, this.logic.index)
    if (this.scene?.engine.renderer) {
      const { dataset } = this.scene.engine.canvas
      dataset.previewStage = this.logic.phase === 'stage' ? String(idx + 1) : 'transition'
      if (this.ctx.stage.closest('[data-media-capture]')) {
        const challenge = this.logic.phase === 'stage' ? this.logic.stage : null
        const cue = challenge instanceof ReactionStage
          ? { kind: challenge.kind, round: challenge.trial, phase: challenge.phase, color: challenge.phase === 'go' ? challenge.color : null }
          : challenge instanceof MemoryStage
            ? { kind: challenge.kind, round: challenge.round, phase: challenge.phase, symbols: challenge.phase === 'show' ? challenge.seq : null }
            : challenge instanceof EstimateStage
              ? { kind: challenge.kind, round: challenge.round, phase: challenge.phase,
                  dots: challenge.dotsVisible(this.now - stageStart(idx)) ? challenge.dots.length : null }
              : null
        dataset.previewCue = JSON.stringify(cue)
      }
    }
    const [top, bottom] = STAGE_BG[idx]
    if(this.scene?.engine.renderer)g.clearRect(0,0,this.c.width,this.c.height)
    else draw.clear(g, top, bottom)
    const total = Math.min(this.ctx.duration, TOTAL_SEC)
    draw.timerBar(g, total - this.now, total)
    this.drawStageChips(g)

    if (this.logic.phase === 'idle') {
      draw.text(g, '🏆 三連冠挑戰', 960, 420, 110, '#2a1d5c', 'center', 900)
      draw.text(g, '反應 → 記憶 → 估算，三關總分最高的人獲勝！', 960, 560, 52, '#2a1d5c')
    } else if (this.logic.phase === 'rank' || this.logic.phase === 'done') {
      this.drawRanking(g)
    } else {
      const s = this.logic.stage!
      const t = this.now - stageStart(this.logic.index)
      // 關卡剩餘時間
      draw.roundRect(g, 1420, 22, 380, 50, 25, 'rgba(0,0,0,0.25)') // 右上角留給設定齒輪
      draw.text(g, `本關剩 ${Math.ceil(Math.max(0, STAGE_SEC - t))} 秒`, 1610, 48, 30)
      if (s instanceof ReactionStage) this.drawReaction(g, s, t)
      else if (s instanceof MemoryStage) this.drawMemory(g, s, t)
      else if (s instanceof EstimateStage) this.drawEstimate(g, s, t)
      this.drawPlayers(g)
    }
  }

  private drawStageChips(g: CanvasRenderingContext2D) {
    for (let i = 0; i < STAGE_COUNT; i++) {
      const x = 40 + i * 190
      const cur = i === this.logic.index
      const done = i < this.logic.index || (i === this.logic.index && this.logic.phase !== 'stage')
      draw.roundRect(g, x, 22, 176, 50, 25, cur ? '#2a1d5c' : done ? 'rgba(42,29,92,0.55)' : 'rgba(255,255,255,0.55)')
      draw.text(g, `${STAGE_ICON[i]} ${STAGE_NAME[STAGES[i]]}`, x + 88, 48, 28, cur || done ? '#fff' : '#2a1d5c')
    }
  }

  private drawTitle(g: CanvasRenderingContext2D, title: string, sub: string) {
    draw.text(g, title, 960, 130, 60, '#2a1d5c', 'center', 900)
    draw.text(g, sub, 960, 190, 34, 'rgba(42,29,92,0.8)', 'center', 700)
  }

  private drawReaction(g: CanvasRenderingContext2D, s: ReactionStage, t: number) {
    this.drawTitle(g, `⚡ 反應關 第 ${s.trial} 輪`, '圓圈變色的瞬間，按下手機上同顏色的按鈕！太早按算偷跑')
    const cx = 960
    const cy = 480
    const col = COLORS.find((c) => c.id === s.color)!
    let fill = '#8d8d9a'
    let label = '等待…'
    if (s.phase === 'go') {
      fill = col.hex
      label = col.label
      const left = Math.max(0, GO_WINDOW - (t - s.phaseAt))
      draw.roundRect(g, 760, 720, 400, 20, 10, 'rgba(0,0,0,0.2)')
      draw.roundRect(g, 760, 720, Math.max(20, 400 * (left / GO_WINDOW)), 20, 10, '#2a1d5c')
    } else if (s.phase === 'result') {
      fill = col.hex
      label = col.label
    }
    const pulse = s.phase === 'go' ? 1 + Math.sin(t * 30) * 0.03 : 1
    if(!this.scene?.engine.renderer){
    g.beginPath()
    g.arc(cx, cy, 210 * pulse, 0, Math.PI * 2)
    g.fillStyle = fill
    g.fill()
    g.lineWidth = 14
    g.strokeStyle = '#fff'
    g.stroke()
    }
    draw.text(g, label, cx, cy + 6, s.phase === 'wait' ? 80 : 150, '#fff', 'center', 900)
  }

  private drawMemory(g: CanvasRenderingContext2D, s: MemoryStage, t: number) {
    const sub =
      s.phase === 'show' ? '記住這 4 個符號的順序！' : s.phase === 'input' ? '蓋牌了！在手機上依序按出來' : '答案揭曉'
    this.drawTitle(g, `🧠 記憶關 第 ${s.round} 輪`, sub)
    const w = 230
    const gap = 40
    const x0 = 960 - (SEQ_LEN * w + (SEQ_LEN - 1) * gap) / 2
    for (let k = 0; k < SEQ_LEN; k++) {
      const x = x0 + k * (w + gap)
      const faceUp = s.phase !== 'input'
      if(!this.scene?.engine.renderer)draw.roundRect(g, x, 300, w, 300, 30, faceUp ? '#fff' : '#5a4bb5', '#2a1d5c', 8)
      draw.text(g, `${k + 1}`, x + 30, 330, 30, faceUp ? '#2a1d5c' : '#fff')
      if (faceUp) draw.text(g, SYMBOLS[s.seq[k]], x + w / 2, 460, 150, '#000')
      else draw.text(g, '?', x + w / 2, 460, 150, '#fff', 'center', 900)
    }
    const span = s.phase === 'show' ? SHOW_SEC : s.phase === 'input' ? INPUT_SEC : 0
    if (span) {
      const left = Math.max(0, span - (t - s.phaseAt))
      draw.roundRect(g, 660, 640, 600, 22, 11, 'rgba(0,0,0,0.2)')
      draw.roundRect(g, 660, 640, Math.max(22, 600 * (left / span)), 22, 11, s.phase === 'show' ? '#ff8c1a' : '#2a1d5c')
    }
  }

  private drawEstimate(g: CanvasRenderingContext2D, s: EstimateStage, t: number) {
    this.drawTitle(g, `🔢 估算關 第 ${s.round} 題`, '畫面上大約有幾個點？在手機上選最接近的數量')
    const fx = 460
    const fy = 230
    const fw = 1000
    const fh = 420
    if(!this.scene?.engine.renderer)draw.roundRect(g, fx, fy, fw, fh, 30, '#fffdf5', '#2a1d5c', 6)
    if (s.dotsVisible(t) || s.phase === 'result') {
      const palette = ['#ff4d6d', '#3a86ff', '#2ec27e', '#ff8c1a', '#9b5de5']
      if(!this.scene?.engine.renderer)s.dots.forEach((d, i) => {
        g.beginPath()
        g.arc(fx + 20 + d.x * (fw - 40), fy + 20 + d.y * (fh - 40), 14 * d.r, 0, Math.PI * 2)
        g.fillStyle = palette[i % palette.length]
        g.fill()
      })
      if (s.phase === 'ask') {
        const left = Math.max(0, DOTS_SEC - (t - s.phaseAt))
        draw.text(g, `${left.toFixed(1)} 秒後蓋起來`, 960, fy + fh + 30, 30, '#2a1d5c')
      }
    } else {
      draw.text(g, '☁️ 點點藏起來了！', 960, fy + fh / 2, 70, '#2a1d5c', 'center', 900)
      const left = Math.max(0, ASK_SEC - (t - s.phaseAt))
      draw.text(g, `作答剩 ${Math.ceil(left)} 秒`, 960, fy + fh + 30, 30, '#2a1d5c')
    }
    // 選項
    const hex = ['#ff8c1a', '#3a86ff', '#9b5de5', '#2ec27e']
    const bw = 200
    const x0 = 960 - (s.options.length * bw + (s.options.length - 1) * 30) / 2
    s.options.forEach((o, i) => {
      const x = x0 + i * (bw + 30)
      const correct = s.phase === 'result' && i === s.correctIndex
      draw.roundRect(g, x, 700, bw, 90, 24, hex[i], correct ? '#fff' : undefined, 8)
      draw.text(g, `${o}`, x + bw / 2, 746, 52, '#fff', 'center', 900)
      if (correct) draw.text(g, '✔', x + bw - 22, 712, 34, '#fff')
    })
    if (s.phase === 'result') draw.text(g, `正確答案：${s.count} 個`, 960, fy + fh + 26, 34, '#e85d04', 'center', 900)
  }

  /** 底部玩家列：本關得分＋本輪狀態 */
  private drawPlayers(g: CanvasRenderingContext2D) {
    const s = this.logic.stage!
    const n = this.ctx.players.length
    const slotW = Math.min(230, 1840 / n)
    const x0 = 960 - (slotW * n) / 2
    const y = 960
    this.ctx.players.forEach((p, i) => {
      const cx = x0 + slotW * i + slotW / 2
      draw.roundRect(g, cx - slotW / 2 + 8, y - 110, slotW - 16, 200, 22, this.scene?.engine.renderer?'rgba(255,255,255,0.12)':'rgba(255,255,255,0.75)')
      if(!this.scene?.engine.renderer)draw.avatar(g, p, cx, y - 60, 36)
      draw.text(g, p.name, cx, y - 5, 26, '#2a1d5c', 'center', 800, slotW - 30)
      draw.text(g, `本關 ${s.points.get(p.id) ?? 0}`, cx, y + 32, 26, '#2a1d5c', 'center', 700)
      draw.text(g, `總分 ${this.logic.totals.get(p.id) ?? 0}`, cx, y + 64, 22, 'rgba(42,29,92,0.7)', 'center', 700)
      // 狀態徽章
      let badge = ''
      if (s instanceof ReactionStage) {
        const a = s.answers.get(p.id)
        if (a) badge = a.ok ? '✅' : '❌'
      } else if (s instanceof MemoryStage) {
        const pr = s.progress.get(p.id)
        if (pr && s.phase !== 'show') badge = pr.failed ? '❌' : pr.doneAt !== null ? '✅' : '●'.repeat(pr.step) + '○'.repeat(SEQ_LEN - pr.step)
      } else if (s instanceof EstimateStage) {
        const a = s.answers.get(p.id)
        if (a) badge = s.phase === 'result' ? (a.ok ? '✅' : '❌') : '✋'
      }
      if (badge) {
        // 放在角色頭部右側，不蓋住臉
        const beside = !!this.scene?.engine.renderer
        draw.text(g, badge, beside ? cx + slotW * 0.31 : cx, beside ? y - 82 : y - 130, badge.length > 2 ? (beside ? 18 : 24) : 40, '#2a1d5c')
      }
      const pop = this.pops.filter((q) => q.id === p.id).pop()
      if (pop) {
        const k = (this.now - pop.at) / 1.2
        g.globalAlpha = 1 - k
        const py = y - (this.scene?.engine.renderer ? 205 : 170) - k * 24, pw = pop.text.length * 26 + 30
        draw.roundRect(g, cx - pw / 2, py - 22, pw, 44, 22, 'rgba(15, 23, 42, 0.82)')
        draw.text(g, pop.text, cx, py + 1, 28, pop.color === '#ff4d4d' ? '#ff9b9b' : pop.color === '#2ec27e' ? '#6ee787' : pop.color)
        g.globalAlpha = 1
      }
    })
  }

  private drawRanking(g: CanvasRenderingContext2D) {
    const i = Math.max(0, this.logic.index)
    const final = this.logic.phase === 'done' || (i === STAGE_COUNT - 1 && this.logic.phase === 'rank')
    const pts = this.logic.stagePoints[i] ?? new Map<string, number>()
    const awards = this.logic.stageAwards[i] ?? new Map<string, number>()
    const r = ranks(pts)
    const title = final ? '🏆 三關總結' : `${STAGE_ICON[i]} ${STAGE_NAME[STAGES[i]]} 排名`
    draw.text(g, title, 960, 140, 72, '#2a1d5c', 'center', 900)
    if (!final) {
      const next = Math.max(0, stageStart(i) + STAGE_SEC + RANK_SEC - this.now)
      draw.text(g, `下一關「${STAGE_NAME[STAGES[i + 1]]}」${Math.ceil(next)} 秒後開始`, 960, 210, 34, '#2a1d5c', 'center', 700)
    }
    const order = this.ctx.players.slice().sort((a, b) =>
      final
        ? (this.logic.totals.get(b.id) ?? 0) - (this.logic.totals.get(a.id) ?? 0)
        : (pts.get(b.id) ?? 0) - (pts.get(a.id) ?? 0),
    )
    const totalsRank = ranks(this.logic.totals)
    const rowH = Math.min(96, 780 / order.length)
    order.forEach((p, k) => {
      const y = 260 + k * rowH
      const rank = final ? totalsRank.get(p.id)! : r.get(p.id)!
      draw.roundRect(g, 360, y, 1200, rowH - 10, 20, k === 0 ? '#fff3b0' : 'rgba(255,255,255,0.8)')
      draw.text(g, `${rank}`, 420, y + (rowH - 10) / 2, 44, '#2a1d5c', 'center', 900)
      draw.avatar(g, p, 500, y + (rowH - 10) / 2, Math.min(34, rowH * 0.36))
      draw.text(g, p.name, 560, y + (rowH - 10) / 2, 36, '#2a1d5c', 'left', 800, 380)
      if (final) {
        const per = this.logic.stageAwards.map((a) => a.get(p.id) ?? 0).join(' + ')
        draw.text(g, `${per} = ${this.logic.totals.get(p.id) ?? 0} 分`, 1530, y + (rowH - 10) / 2, 36, '#2a1d5c', 'right')
      } else {
        draw.text(g, `本關 ${pts.get(p.id) ?? 0}`, 1130, y + (rowH - 10) / 2, 32, 'rgba(42,29,92,0.75)', 'right', 700)
        draw.text(g, `+${awards.get(p.id) ?? 0}`, 1300, y + (rowH - 10) / 2, 40, '#e85d04', 'right', 900)
        draw.text(g, `總分 ${this.logic.totals.get(p.id) ?? 0}`, 1530, y + (rowH - 10) / 2, 32, '#2a1d5c', 'right')
      }
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 只有離散按鍵，沒有連續狀態要歸零；斷線的人這段時間不得分
  }

  getResult() {
    if (!this.logic.over && this.now < this.ctx.duration) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy(){this.scene?.dispose()}
}

export default defineGame({
  gameId: '109-triple-challenge',
  thumbnail: '🏆',
  instructions: [
    `連續三個小關，各約 ${STAGE_SEC} 秒：⚡反應關 → 🧠記憶關 → 🔢估算關，每關手機按鈕都會換`,
    '反應關：圓圈變色瞬間按同色；記憶關：記住 4 個符號順序再依序按；估算關：選最接近的點數',
    `每關依表現排名給 10/7/5/3/2/1 分，每關結束顯示排名 ${RANK_SEC} 秒，三關加總最高者獲勝`,
  ],
  controller: {
    type: 'multi-button',
    buttons: COLORS.map((c) => ({ id: c.id, label: c.label, color: c.hex })),
    columns: 2,
  },
  scoring: { unit: '分' },
  create: (ctx) => new TripleChallenge(ctx),
})
