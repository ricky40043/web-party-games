import { defineGame, draw, type Canvas2D, type ControllerState, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { MASK, REVEAL_TIME, ROUND_TIME, ROUNDS, ScratchLogic, WRONG_LOCK } from './logic'

class ScratchCard implements MiniGame {
  private logic!: ScratchLogic
  private c!: Canvas2D
  private now = 0
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()
  private flash = new Map<string, { at: number; ok: boolean; cell: number; points?: number }>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new ScratchLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.logic.phaseStart = this.now
    this.announce()
  }

  private announce() {
    const t = this.logic.theme
    this.ctx.players.forEach((p) =>
      this.sendTo(p.id, {
        prompt: `第 ${this.logic.round + 1} / ${ROUNDS} 張：刮開找出 ${t.target}（${t.name}）`,
        score: '拖曳＝刮開，看到後在那裡點一下',
        locked: false,
      }),
    )
    this.ctx.audio.whoosh()
  }

  /** 手機個人狀態：同一人 300ms 內最多一次，太快的合併排隊 */
  private sendTo(id: string, state: ControllerState) {
    const last = this.lastSent.get(id) ?? -9
    const merged = { ...this.pending.get(id), ...state }
    if (this.now - last >= 0.3) {
      this.lastSent.set(id, this.now)
      this.pending.delete(id)
      this.ctx.sendToPlayers(merged, [id])
    } else {
      this.pending.set(id, merged)
    }
  }

  onPlayerInput(input: PlayerInput) {
    const d = input.inputData ?? {}
    const x = Number(d.x)
    const y = Number(d.y)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    const p = { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) }
    const id = input.playerId
    if (input.inputType === 'tap') {
      this.logic.tap(id, p, this.now)
      return
    }
    if (input.inputType !== 'drag') return
    const round = this.logic.round
    const res = this.logic.drag(id, p, Number(d.down) === 1, this.now)
    if (res.result === 'correct') {
      this.flash.set(id, { at: this.now, ok: true, cell: this.logic.players.get(id)!.card.target, points: res.points })
      this.ctx.audio.success()
      this.sendTo(id, {
        prompt: `✅ 找到了！第 ${res.rank} 個 +${res.points}`,
        score: `總分 ${this.logic.players.get(id)!.total}`,
        locked: true,
      })
    } else if (res.result === 'wrong') {
      this.flash.set(id, { at: this.now, ok: false, cell: res.cell })
      this.ctx.audio.fail()
      this.sendTo(id, { prompt: `❌ 不是這格！鎖定 ${WRONG_LOCK} 秒`, locked: true })
      this.ctx.after(WRONG_LOCK, () => {
        if (this.logic.round !== round || this.logic.phase !== 'playing' || this.logic.hasFound(id)) return
        this.sendTo(id, { prompt: `繼續刮！找出 ${this.logic.theme.target}`, locked: false })
      })
    }
  }

  update(_dt: number, now: number) {
    this.now = now
    const ev = this.logic.advance(now)
    if (ev === 'reveal') {
      this.ctx.audio.tick()
      this.logic.players.forEach((s, id) => {
        if (s.foundRank === null) this.sendTo(id, { prompt: `時間到！答案在大螢幕`, locked: true })
      })
    } else if (ev === 'next') {
      this.flash.clear()
      this.announce()
    } else if (ev === 'over') {
      this.pending.clear()
      this.ctx.sendToPlayers({ prompt: '結束！看大螢幕', locked: true })
      this.ctx.end()
    }
    this.pending.forEach((state, id) => {
      if (now - (this.lastSent.get(id) ?? -9) >= 0.3) {
        this.pending.delete(id)
        this.lastSent.set(id, now)
        this.ctx.sendToPlayers(state, [id])
      }
    })
    this.render()
  }

  private render() {
    const { g } = this.c
    const L = this.logic
    draw.clear(g, '#ffe8a3', '#ff9fb2')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, `第 ${Math.min(L.round + 1, ROUNDS)} / ${ROUNDS} 張`, 50, 47, 40, '#7a1f3d', 'left')
    const left = L.phase === 'playing' ? ROUND_TIME - (this.now - L.phaseStart) : REVEAL_TIME - (this.now - L.phaseStart)
    draw.text(
      g,
      L.phase === 'playing' ? `本張剩 ${Math.max(0, Math.ceil(left))} 秒` : L.phase === 'reveal' ? '揭曉！' : '結束',
      1870,
      47,
      40,
      '#7a1f3d',
      'right',
    )
    const t = L.theme
    draw.text(g, `刮開卡片，找出 ${t.target} ${t.name}！看到後在手機同一個位置點一下`, 960, 118, 40, '#7a1f3d')

    const cells = draw.grid(this.ctx.players.length, 150, 1060)
    const reveal = L.phase !== 'playing'
    this.ctx.players.forEach((p, i) => {
      const cell = cells[i]
      const s = L.players.get(p.id)!
      const head = Math.min(54, cell.h * 0.12)
      const size = Math.min(cell.w - 40, cell.h - head - 30)
      const x = cell.cx - size / 2
      const y = cell.y + head + 14
      // 名牌
      const r = head * 0.42
      draw.avatar(g, p, x + r, cell.y + head / 2 + 4, r)
      draw.text(g, p.name, x + r * 2 + 12, cell.y + head / 2 + 4, Math.min(30, head * 0.55), '#3b1a2a', 'left')
      draw.text(g, `${s.total}`, x + size, cell.y + head / 2 + 4, Math.min(32, head * 0.6), '#3b1a2a', 'right')

      // 卡片底
      draw.roundRect(g, x - 8, y - 8, size + 16, size + 16, 22, p.hex)
      draw.roundRect(g, x, y, size, size, 16, '#fffaf0')
      const cs = size / 3
      g.save()
      g.beginPath()
      g.roundRect(x, y, size, size, 16)
      g.clip()
      for (let k = 0; k < 9; k++) {
        const cx = x + (k % 3) * cs
        const cy = y + Math.floor(k / 3) * cs
        g.fillStyle = (k + Math.floor(k / 3)) % 2 ? '#fff1c9' : '#fffaf0'
        g.fillRect(cx, cy, cs, cs)
        g.font = `${Math.round(cs * 0.62)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.fillText(s.card.cells[k], cx + cs / 2, cy + cs / 2 + cs * 0.04)
      }
      // 刮刮層：每列合併成連續區段再畫，8 人也不會太重
      if (!reveal) {
        const grad = g.createLinearGradient(x, y, x + size, y + size)
        grad.addColorStop(0, '#d9dce4')
        grad.addColorStop(0.5, '#a9aebc')
        grad.addColorStop(1, '#cfd3dc')
        g.fillStyle = grad
        const u = size / MASK
        for (let my = 0; my < MASK; my++) {
          let run = -1
          for (let mx = 0; mx <= MASK; mx++) {
            const covered = mx < MASK && s.card.mask[my * MASK + mx] === 1
            if (covered && run < 0) run = mx
            if (!covered && run >= 0) {
              g.fillRect(x + run * u, y + my * u, (mx - run) * u + 0.6, u + 0.6)
              run = -1
            }
          }
        }
      }
      g.restore()
      // 格線
      g.strokeStyle = 'rgba(122,31,61,0.25)'
      g.lineWidth = 2
      for (let k = 1; k < 3; k++) {
        g.beginPath()
        g.moveTo(x + k * cs, y)
        g.lineTo(x + k * cs, y + size)
        g.moveTo(x, y + k * cs)
        g.lineTo(x + size, y + k * cs)
        g.stroke()
      }
      // 刮刀位置
      if (s.last && !reveal) {
        g.beginPath()
        g.arc(x + s.last.x * size, y + s.last.y * size, Math.max(8, size * 0.04), 0, Math.PI * 2)
        g.fillStyle = p.hex
        g.fill()
        g.lineWidth = 3
        g.strokeStyle = '#fff'
        g.stroke()
      }
      // 答案框
      const f = this.flash.get(p.id)
      if (reveal || s.foundRank !== null) {
        const tc = s.card.target
        draw.roundRect(g, x + (tc % 3) * cs + 4, y + Math.floor(tc / 3) * cs + 4, cs - 8, cs - 8, 12, undefined, '#2f9e44', 8)
      }
      if (f && !f.ok && this.now - f.at < WRONG_LOCK) {
        draw.roundRect(g, x + (f.cell % 3) * cs + 4, y + Math.floor(f.cell / 3) * cs + 4, cs - 8, cs - 8, 12, 'rgba(255,77,77,0.35)', '#e03131', 8)
      }
      if (L.isLocked(p.id, this.now) && !reveal) {
        draw.roundRect(g, x, y, size, size, 16, 'rgba(120,0,0,0.25)')
        draw.text(g, `🔒 ${Math.ceil(s.lockUntil - this.now)}`, cell.cx, y + size / 2, size * 0.18, '#fff')
      }
      if (s.foundRank !== null) {
        const since = f?.ok ? this.now - f.at : 9
        const pop = since < 0.3 ? 1 + (0.3 - since) * 1.2 : 1
        draw.roundRect(g, cell.cx - size * 0.3, y + size - size * 0.2, size * 0.6, size * 0.16, size * 0.08, '#2f9e44')
        draw.text(g, `第 ${s.foundRank} 名 +${f?.points ?? ''}`, cell.cx, y + size - size * 0.12, size * 0.08 * pop, '#fff')
      }
    })
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.release(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.rejoin(playerId)
  }

  getResult() {
    if (!this.logic.isOver()) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '043-scratch-card',
  thumbnail: '🎫',
  instructions: [
    '大螢幕上每人一張刮刮卡，手機上拖曳就能刮開自己那張',
    '刮到題目要的圖案後，在手機同一個位置「點一下」確認',
    `點對依先後得 100 / 80 / 65…分，點錯鎖 ${WRONG_LOCK} 秒；${ROUNDS} 張總分最高者勝`,
  ],
  controller: { type: 'touchpad', mode: 'free' },
  scoring: { unit: '分' },
  create: (ctx) => new ScratchCard(ctx),
})
