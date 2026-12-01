import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { BOMB_PENALTY, FRUIT_R, FruitLogic, itemPos, type Pt } from './logic'

interface Trail {
  a: Pt
  b: Pt
  at: number
}
interface Popup {
  text: string
  color: string
  x: number
  y: number
  at: number
}

const EMOJI_FONT = 'system-ui, "Apple Color Emoji", "Segoe UI Emoji"'

class FruitSlice implements MiniGame {
  private logic!: FruitLogic
  private c!: Canvas2D
  private now = 0
  private trails = new Map<string, Trail[]>()
  private popups = new Map<string, Popup[]>()
  private shake = new Map<string, number>()
  private lastSent = new Map<string, number>()
  private dirty = new Set<string>()
  private ended = false

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new FruitLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
    )
    this.ctx.players.forEach((p) => {
      this.trails.set(p.id, [])
      this.popups.set(p.id, [])
    })
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.ctx.sendToPlayers({ prompt: `快速劃線切水果！別切到 💣（−${BOMB_PENALTY}）`, locked: false, score: '0 分' })
  }

  onPlayerInput(input: PlayerInput) {
    const d = input.inputData ?? {}
    const x = Number(d.x)
    const y = Number(d.y)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    const p = { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) }
    const id = input.playerId
    const ms = this.ctx.inputTime(input)
    if (input.inputType === 'tap') {
      this.logic.penDown(id, p, ms, this.now)
      return
    }
    if (input.inputType !== 'drag') return
    const s = this.logic.slicers.get(id)
    const prev = s?.last ? { x: s.last.x, y: s.last.y } : null
    const res = this.logic.swipe(id, p, Number(d.down) === 1, ms, this.now)
    if (!res.blade || !prev) return
    this.trails.get(id)?.push({ a: prev, b: p, at: this.now })
    if (res.cuts.length || res.bomb) this.dirty.add(id)
    for (const c of res.cuts) {
      const pos = itemPos(c.item, this.now)
      this.popups.get(id)?.push({
        text: c.combo > 1 ? `+${c.points} ${c.combo}連！` : `+${c.points}`,
        color: c.combo > 1 ? '#ffd60a' : '#ffffff',
        x: pos.x,
        y: pos.y,
        at: this.now,
      })
      this.ctx.audio.beep(520 + c.combo * 120, 0.08, 'square', 0.12)
    }
    if (res.bomb) {
      this.shake.set(id, this.now)
      this.popups.get(id)?.push({ text: `💥 −${BOMB_PENALTY}`, color: '#ff4d4d', x: p.x, y: p.y, at: this.now })
      this.ctx.audio.fail()
    }
  }

  update(_dt: number, now: number) {
    this.now = now
    if (this.logic.isOver(now) && !this.ended) {
      this.ended = true
      this.ctx.sendToPlayers({ prompt: '時間到！看大螢幕', locked: true })
      this.ctx.end()
    }
    // 手機個人分數：有變化才送，同一人 ≥300ms 一次
    this.dirty.forEach((id) => {
      if (now - (this.lastSent.get(id) ?? -9) < 0.3) return
      this.dirty.delete(id)
      this.lastSent.set(id, now)
      this.ctx.sendToPlayers({ score: `${this.logic.slicers.get(id)!.score} 分` }, [id])
    })
    this.trails.forEach((list, id) => this.trails.set(id, list.filter((t) => now - t.at < 0.25)))
    this.popups.forEach((list, id) => this.popups.set(id, list.filter((t) => now - t.at < 0.8)))
    this.render()
  }

  private render() {
    const { g } = this.c
    const L = this.logic
    draw.clear(g, '#ffb35c', '#e8590c')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '🍉 快速劃線切水果，別碰 💣', 50, 47, 34, '#fff', 'left')

    const cells = draw.grid(this.ctx.players.length, 96, 1060)
    const active = L.active(this.now)
    this.ctx.players.forEach((p, i) => {
      const cell = cells[i]
      const s = L.slicers.get(p.id)!
      const head = Math.min(50, cell.h * 0.11)
      const size = Math.min(cell.w - 24, cell.h - head - 16)
      const since = this.now - (this.shake.get(p.id) ?? -9)
      const jig = since < 0.35 ? Math.sin(since * 80) * 12 * (1 - since / 0.35) : 0
      const x = cell.cx - size / 2 + jig
      const y = cell.y + head + 8
      // 名牌
      const r = head * 0.42
      draw.avatar(g, p, cell.cx - size / 2 + r, cell.y + head / 2 + 2, r)
      draw.text(g, p.name, cell.cx - size / 2 + r * 2 + 12, cell.y + head / 2 + 2, Math.min(30, head * 0.6), '#fff', 'left')
      draw.text(g, `${s.score} 分`, cell.cx + size / 2, cell.y + head / 2 + 2, Math.min(34, head * 0.7), '#fff6bf', 'right', 900)

      // 果盤
      draw.roundRect(g, x - 6, y - 6, size + 12, size + 12, 26, p.hex)
      const wood = g.createLinearGradient(x, y, x, y + size)
      wood.addColorStop(0, '#7a4a24')
      wood.addColorStop(1, '#4a2a12')
      g.save()
      g.beginPath()
      g.roundRect(x, y, size, size, 20)
      g.fillStyle = wood
      g.fill()
      g.clip()
      g.strokeStyle = 'rgba(255,255,255,0.06)'
      g.lineWidth = 3
      for (let k = 1; k < 8; k++) {
        g.beginPath()
        g.moveTo(x, y + (size * k) / 8)
        g.lineTo(x + size, y + (size * k) / 8 + 10)
        g.stroke()
      }
      if (since < 0.25) {
        g.fillStyle = `rgba(255,80,40,${0.5 * (1 - since / 0.25)})`
        g.fillRect(x, y, size, size)
      }

      const fs = FRUIT_R * size * 2.1
      g.font = `${Math.round(fs)}px ${EMOJI_FONT}`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      for (const it of active) {
        const pos = itemPos(it, this.now)
        const px = x + pos.x * size
        const py = y + pos.y * size
        const cutAt = s.cut.get(it.id)
        const spin = (this.now - it.t0) * (it.id % 2 ? 2.2 : -1.8)
        if (cutAt === undefined) {
          g.save()
          g.translate(px, py)
          g.rotate(spin)
          if (it.bomb) {
            g.shadowColor = '#ff2d2d'
            g.shadowBlur = 18
          }
          g.fillText(it.kind, 0, fs * 0.04)
          g.restore()
          continue
        }
        const age = this.now - cutAt
        if (age > 0.7) continue
        if (it.bomb) {
          g.save()
          g.globalAlpha = 1 - age / 0.7
          g.font = `${Math.round(fs * (1 + age * 2))}px ${EMOJI_FONT}`
          g.fillText('💥', px, py)
          g.restore()
          continue
        }
        // 切成兩半往左右飛
        for (const side of [-1, 1]) {
          g.save()
          g.globalAlpha = 1 - age / 0.7
          g.translate(px + side * age * size * 0.25, py + age * age * size * 0.6)
          g.rotate(spin + side * age * 4)
          g.beginPath()
          g.rect(side < 0 ? -fs : 0, -fs, fs, fs * 2)
          g.clip()
          g.fillText(it.kind, 0, fs * 0.04)
          g.restore()
        }
      }

      // 刀光
      g.lineCap = 'round'
      for (const t of this.trails.get(p.id)!) {
        const a = 1 - (this.now - t.at) / 0.25
        g.strokeStyle = `rgba(255,255,255,${0.9 * a})`
        g.lineWidth = 10 * a + 2
        g.beginPath()
        g.moveTo(x + t.a.x * size, y + t.a.y * size)
        g.lineTo(x + t.b.x * size, y + t.b.y * size)
        g.stroke()
      }
      // 加分字
      for (const pu of this.popups.get(p.id)!) {
        const age = this.now - pu.at
        g.save()
        g.globalAlpha = 1 - age / 0.8
        draw.text(g, pu.text, x + pu.x * size, y + pu.y * size - age * 60, Math.max(22, size * 0.07), pu.color, 'center', 900)
        g.restore()
      }
      g.restore()
    })
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.release(playerId)
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '044-fruit-slice',
  thumbnail: '🍉',
  instructions: [
    '大螢幕上每人一個果盤，水果會從下面拋上來',
    '在手機上快速劃線就是刀光，劃過自己果盤裡的水果就切開 +1',
    `一刀連切多顆有連段加成，切到 💣 扣 ${BOMB_PENALTY} 分；時間到分數最高者勝`,
  ],
  controller: { type: 'touchpad', mode: 'free' },
  scoring: { unit: '分' },
  create: (ctx) => new FruitSlice(ctx),
})
