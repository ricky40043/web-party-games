import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { LumberChopLogic, makeBranches, STUN_SEC, type Side } from './logic'

const VISIBLE = 7 // 畫面上看得到的樹幹節數

class LumberChop implements MiniGame {
  private logic!: LumberChopLogic
  private c!: Canvas2D
  private now = 0
  private chopAnim = new Map<string, { at: number; side: Side }>()
  private lastSent = new Map<string, number>()
  private dirty = new Set<string>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new LumberChopLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      makeBranches(this.ctx.random),
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.ctx.sendToPlayers({ prompt: '左右砍樹，小心樹枝！', locked: false, score: '0 節' })
  }

  /** 輸入發生時的遊戲時間（秒）：用伺服器時鐘的延遲回推 */
  private inputGameTime(input: PlayerInput) {
    const lag = Math.max(0, this.ctx.now() - this.ctx.inputTime(input)) / 1000
    return Math.max(0, this.ctx.gameTime() - lag)
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    const side = input.inputData?.id
    if (side !== 'L' && side !== 'R') return
    const id = input.playerId
    const res = this.logic.chop(id, side, this.inputGameTime(input), this.ctx.gameTime())
    if (res === 'ignored') return
    this.chopAnim.set(id, { at: this.now, side })
    if (res === 'hit') {
      this.ctx.audio.fail()
      const p = this.logic.players.get(id)!
      this.ctx.sendToPlayers({ prompt: '💫 被樹枝打到了！', locked: true, score: `${p.chopped} 節` }, [id])
      this.lastSent.set(id, this.now)
      this.dirty.delete(id)
      // 暈眩結束（依遊戲時間）解鎖
      this.ctx.after(Math.max(0.05, p.stunUntil - this.ctx.gameTime()), () => {
        if (p.outAt !== null || this.logic.isOver(this.ctx.gameTime())) return
        this.ctx.sendToPlayers({ prompt: '繼續砍！', locked: false, score: `${p.chopped} 節` }, [id])
        this.lastSent.set(id, this.now)
      })
    } else {
      this.ctx.audio.beep(side === 'L' ? 330 : 392, 0.05, 'square', 0.15)
      this.dirty.add(id)
    }
  }

  update(dt: number, now: number) {
    this.now = now
    for (const id of this.logic.tick(dt, now)) {
      const p = this.logic.players.get(id)!
      this.ctx.sendToPlayers({ prompt: '😵 體力耗盡！', locked: true, score: `${p.chopped} 節` }, [id])
      this.dirty.delete(id)
    }
    // 個人分數最多每 300ms 送一次
    this.dirty.forEach((id) => {
      if (now - (this.lastSent.get(id) ?? -1) < 0.3) return
      this.dirty.delete(id)
      this.lastSent.set(id, now)
      this.ctx.sendToPlayers({ score: `${this.logic.players.get(id)!.chopped} 節` }, [id])
    })
    if (this.logic.isOver(now)) this.ctx.end()
    this.render()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#8fd8ff', '#c8f0a8')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    const cells = draw.grid(this.ctx.players.length, 90, 1060, 30, 1890)
    this.ctx.players.forEach((pl, i) => {
      const cell = cells[i]
      const p = this.logic.players.get(pl.id)!
      const x = cell.x + 8
      const y = cell.y + 8
      const w = cell.w - 16
      const h = cell.h - 16
      draw.roundRect(g, x, y, w, h, 24, 'rgba(255,255,255,0.35)', pl.hex, 5)
      // 名字與分數
      const fs = Math.min(34, h * 0.07)
      draw.text(g, pl.name, x + 20, y + fs, fs, '#1d3b1d', 'left')
      draw.text(g, `🪵 ${p.chopped}`, x + w - 20, y + fs, fs * 1.2, '#7a3d12', 'right')
      // 體力條
      const by = y + fs * 2 + 4
      const bw = w - 40
      draw.roundRect(g, x + 20, by, bw, 16, 8, 'rgba(0,0,0,0.25)')
      const st = p.stamina
      if (st > 0) draw.roundRect(g, x + 20, by, Math.max(16, bw * st), 16, 8, st > 0.5 ? '#3ddc84' : st > 0.25 ? '#ffc12e' : '#ff4d4d')
      // 地面
      const ground = y + h - 14
      g.fillStyle = '#6bbf4e'
      g.fillRect(x + 6, ground - 6, w - 12, 14)
      // 樹幹
      const top = by + 30
      const segH = Math.max(14, (ground - 30 - top) / VISIBLE)
      const trunkW = Math.min(w * 0.16, segH * 1.4)
      const cx = cell.cx
      const anim = this.chopAnim.get(pl.id)
      const since = anim ? this.now - anim.at : 9
      const shake = since < 0.1 ? Math.sin(since * 120) * 4 : 0
      // 樹樁
      draw.roundRect(g, cx - trunkW * 0.6, ground - 30, trunkW * 1.2, 30, 6, '#7a4a22')
      for (let k = VISIBLE - 1; k >= 0; k--) {
        const idx = p.chopped + k
        const sy = ground - 30 - (k + 1) * segH
        const sx = cx - trunkW / 2 + shake
        draw.roundRect(g, sx, sy + 1, trunkW, segH - 2, 6, k % 2 ? '#9c5f2e' : '#b06d36')
        const b = this.logic.branchAt(idx)
        if (b) {
          const dir = b === 'L' ? -1 : 1
          const bx = b === 'L' ? sx - trunkW * 1.6 : sx + trunkW
          g.fillStyle = '#7a4a22'
          g.fillRect(bx, sy + segH * 0.35, trunkW * 1.6, segH * 0.3)
          g.font = `${Math.round(segH * 0.9)}px system-ui, "Apple Color Emoji"`
          g.textAlign = 'center'
          g.textBaseline = 'middle'
          g.fillText('🍃', cx + dir * (trunkW * 2.1), sy + segH * 0.4)
        }
      }
      // 飛出去的木塊
      if (anim && since < 0.35) {
        const t = since / 0.35
        const dir = anim.side === 'L' ? 1 : -1
        g.globalAlpha = 1 - t
        draw.roundRect(g, cx - trunkW / 2 + dir * t * w * 0.35, ground - 30 - segH - t * 40, trunkW, segH - 2, 6, '#b06d36')
        g.globalAlpha = 1
      }
      // 玩家
      const r = Math.min(34, segH * 0.9, w * 0.08)
      const px = cx + (p.side === 'L' ? -1 : 1) * (trunkW / 2 + r + 10)
      const py = ground - r - 4
      draw.avatar(g, pl, px, py, r)
      g.font = `${Math.round(r * 1.1)}px system-ui, "Apple Color Emoji"`
      g.fillText('🪓', px + (p.side === 'L' ? 1 : -1) * r * 0.9, py - r * 0.9)
      if (this.logic.isStunned(pl.id, this.now)) {
        const left = p.stunUntil - this.now
        draw.text(g, '💫', px, py - r * 1.6 - Math.sin(this.now * 10) * 4, r * 1.2)
        draw.text(g, `${left.toFixed(1)}`, px, py + r * 1.5, r * 0.6, '#ff4d4d')
      }
      if (p.outAt !== null) {
        draw.roundRect(g, x, y, w, h, 24, 'rgba(30,30,30,0.45)')
        draw.text(g, '😵 體力耗盡', cell.cx, cell.cy, Math.min(56, w * 0.1), '#fff')
      }
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 按鍵遊戲沒有連續狀態；斷線的人體力會自然耗盡
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '013-lumber-chop',
  thumbnail: '🪓',
  instructions: [
    '按「左砍」站到樹左邊砍一節，按「右砍」站到右邊砍一節',
    `樹往下掉時，若你那側有樹枝就會被打暈 ${STUN_SEC} 秒——看大螢幕換邊閃開`,
    '體力會一直下降，砍樹才能回復；歸零就出局，砍最多節的人獲勝',
  ],
  controller: {
    type: 'multi-button',
    columns: 2,
    buttons: [
      { id: 'L', label: '⬅️ 左砍', color: '#3a86ff' },
      { id: 'R', label: '右砍 ➡️', color: '#ff8c1a' },
    ],
  },
  scoring: { unit: '節' },
  create: (ctx) => new LumberChop(ctx),
})
