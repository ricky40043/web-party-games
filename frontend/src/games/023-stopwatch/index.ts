import { defineGame, draw, type Canvas2D, type ControllerState, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { describeDiff, MISS, ROUNDS, StopwatchLogic, VISIBLE } from './logic'

class Stopwatch implements MiniGame {
  private logic!: StopwatchLogic
  private c!: Canvas2D
  private now = 0
  private offsetMs = 0 // 伺服器時鐘 ms − 遊戲時間 ms
  private lastTickSec = -1
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()

  constructor(private ctx: GameContext) {}

  initialize() {
    const raws = Array.from({ length: ROUNDS }, () => this.ctx.random())
    this.logic = new StopwatchLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      raws,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.offsetMs = this.ctx.now() - this.ctx.gameTime() * 1000
    this.onPhase()
  }

  private broadcast(state: ControllerState) {
    this.ctx.sendToPlayers(state)
    this.ctx.players.forEach((p) => {
      this.lastSent.set(p.id, this.now)
      this.pending.delete(p.id)
    })
  }

  /** 個人訊息節流：同一人最多每 300ms 一次 */
  private queue(id: string, state: ControllerState) {
    this.pending.set(id, { ...this.pending.get(id), ...state })
    this.flush(id)
  }

  private flush(id: string) {
    const st = this.pending.get(id)
    if (!st || this.now - (this.lastSent.get(id) ?? -1) < 0.3) return
    this.pending.delete(id)
    this.lastSent.set(id, this.now)
    this.ctx.sendToPlayers(st, [id])
  }

  private revealFor(id: string) {
    const L = this.logic
    const e = L.entries.get(id)![L.round]
    return { prompt: `第 ${L.round + 1} 輪：${describeDiff(e)}`, score: `累計誤差 ${L.total(id).toFixed(2)} 秒`, locked: true }
  }

  private onPhase() {
    const L = this.logic
    const n = L.round + 1
    if (L.phase === 'intro') {
      this.broadcast({ prompt: `第 ${n} 輪：目標 ${L.target} 秒，準備…`, locked: true })
    } else if (L.phase === 'run') {
      this.lastTickSec = -1
      this.ctx.audio.beep(880, 0.12, 'square', 0.2)
      this.broadcast({ prompt: `第 ${n} 輪計時開始！心中數到 ${L.target} 秒按下`, locked: false })
    } else if (L.phase === 'reveal') {
      this.ctx.audio.success()
      this.ctx.players.forEach((p) => this.queue(p.id, this.revealFor(p.id)))
    }
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    const id = input.playerId
    const pressAt = (this.ctx.inputTime(input) - this.offsetMs) / 1000
    if (this.logic.press(id, pressAt, this.now) === null) return
    this.ctx.audio.hit()
    if (this.logic.phase === 'reveal') this.queue(id, this.revealFor(id))
    else this.queue(id, { prompt: '已按下！等其他人…', locked: true })
  }

  update(_dt: number, now: number) {
    this.now = now
    if (now > 0) this.offsetMs = this.ctx.now() - now * 1000
    if (this.logic.tick(now)) this.onPhase()
    const L = this.logic
    if (L.phase === 'run') {
      const sec = Math.floor(now - L.runStart)
      if (sec !== this.lastTickSec && now - L.runStart < VISIBLE) this.ctx.audio.tick()
      this.lastTickSec = sec
    }
    this.pending.forEach((_s, id) => this.flush(id))
    if (L.isOver(now)) this.ctx.end()
    this.render()
  }

  private render() {
    const { g } = this.c
    const L = this.logic
    draw.clear(g, '#ffe7a8', '#ff9f6e')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)

    // 左上：輪次、目標
    const done = L.phase === 'done'
    draw.text(g, done ? '全部結束！' : `第 ${L.round + 1} / ${ROUNDS} 輪`, 330, 200, 56, '#5a2a00')
    if (!done) {
      draw.text(g, '目標', 330, 300, 40, '#5a2a00')
      draw.text(g, `${L.target.toFixed(1)} 秒`, 330, 390, 110, '#c2185b')
    }

    // 中間：碼錶
    const cx = 960
    const cy = 370
    const R = 230
    g.beginPath()
    g.arc(cx, cy, R, 0, Math.PI * 2)
    g.fillStyle = '#fff'
    g.fill()
    g.lineWidth = 16
    g.strokeStyle = '#3a3a48'
    g.stroke()
    draw.roundRect(g, cx - 40, cy - R - 60, 80, 50, 12, '#3a3a48')
    let shown = '0.00'
    let sub = '準備…'
    let hand = 0
    if (L.phase === 'run') {
      const el = this.now - L.runStart
      if (el < VISIBLE) {
        shown = el.toFixed(2)
        sub = `${(VISIBLE - el).toFixed(1)} 秒後隱藏`
        hand = el
      } else {
        shown = '??.??'
        sub = '碼錶隱藏了，心中默數！'
        hand = -1
      }
    } else if (L.phase === 'reveal' || done) {
      shown = (L.targets[L.round] ?? 0).toFixed(2)
      sub = done ? '看看總誤差' : '公布結果！'
      hand = L.targets[L.round] ?? 0
    }
    // 刻度
    for (let k = 0; k < 60; k++) {
      const a = (k / 60) * Math.PI * 2 - Math.PI / 2
      const inner = k % 5 ? R - 24 : R - 42
      g.strokeStyle = '#3a3a48'
      g.lineWidth = k % 5 ? 3 : 6
      g.beginPath()
      g.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner)
      g.lineTo(cx + Math.cos(a) * (R - 12), cy + Math.sin(a) * (R - 12))
      g.stroke()
    }
    if (hand >= 0) {
      const a = ((hand % 10) / 10) * Math.PI * 2 - Math.PI / 2 // 一圈 10 秒
      g.strokeStyle = '#e53935'
      g.lineWidth = 8
      g.beginPath()
      g.moveTo(cx, cy)
      g.lineTo(cx + Math.cos(a) * (R - 55), cy + Math.sin(a) * (R - 55))
      g.stroke()
    }
    draw.text(g, shown, cx, cy + 60, 96, hand < 0 ? '#9e9e9e' : '#222')
    draw.text(g, sub, cx, cy + R + 50, 40, '#5a2a00')

    // 右上：說明
    draw.text(g, '一圈 = 10 秒', 1590, 260, 36, '#5a2a00')
    draw.text(g, `沒按算 ${MISS} 秒誤差`, 1590, 320, 36, '#5a2a00')
    draw.text(g, '誤差越小越好', 1590, 380, 36, '#5a2a00')

    // 下方：玩家卡片
    const cells = draw.grid(this.ctx.players.length, 680, 1060)
    this.ctx.players.forEach((p, i) => {
      const cell = cells[i]
      const pressed = L.pressedThisRound(p.id)
      draw.roundRect(g, cell.x + 8, cell.y + 8, cell.w - 16, cell.h - 16, 22, 'rgba(255,255,255,0.75)', p.hex, 5)
      const r = Math.min(34, cell.h * 0.18)
      draw.avatar(g, p, cell.x + 30 + r, cell.y + cell.h * 0.32, r)
      const fs = Math.min(32, cell.h * 0.16)
      draw.text(g, p.name, cell.x + 50 + r * 2, cell.y + cell.h * 0.32, fs, '#333', 'left')
      let status = ''
      let color = '#333'
      if (L.phase === 'run') status = pressed ? '✅ 已按' : '…'
      else if (L.phase === 'reveal' || done) {
        const e = L.entries.get(p.id)![L.round]
        status = describeDiff(e)
        color = !e || e.diff === null ? '#c62828' : e.error < 0.3 ? '#2e7d32' : '#333'
      }
      draw.text(g, status, cell.x + 30, cell.y + cell.h * 0.68, fs, color, 'left')
      draw.text(g, `累計 ${L.total(p.id).toFixed(2)}`, cell.x + cell.w - 30, cell.y + cell.h * 0.68, fs * 0.8, '#666', 'right')
    })
  }

  pause() {}
  resume() {
    this.offsetMs = this.ctx.now() - this.ctx.gameTime() * 1000
  }
  onPlayerDisconnected() {
    // 單鍵遊戲沒有連續狀態；斷線沒按的輪次算 5 秒誤差
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), lowerIsBetter: true, details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '023-stopwatch',
  thumbnail: '⏱️',
  instructions: [
    `共 ${ROUNDS} 輪，每輪大螢幕會給一個目標秒數（5～10 秒）`,
    `碼錶開始跑 ${VISIBLE} 秒後就會隱藏，心中默數到目標秒數時按下手機按鈕`,
    `每輪只算第一下；沒按或太晚算 ${MISS} 秒誤差，3 輪總誤差最小的人獲勝`,
  ],
  controller: { type: 'single-button', label: '停！' },
  scoring: { lowerIsBetter: true, unit: '秒' },
  create: (ctx) => new Stopwatch(ctx),
})
