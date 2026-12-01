import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { BEND_COOLDOWN, HammerNailsLogic, NAIL_HEIGHT, type HitResult } from './logic'

interface Fx {
  swingAt: number // 最近一次槌子落下（遊戲秒）
  result: HitResult['kind'] | null
  perfect: boolean
  resultAt: number
}

const SEND_GAP = 0.3 // 手機提示同一人最少間隔（秒）

class HammerNails implements MiniGame {
  private logic!: HammerNailsLogic
  private c!: Canvas2D
  private now = 0
  private over = false
  private fx = new Map<string, Fx>()
  private lastSent = new Map<string, number>()
  private pendingSend = new Set<string>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new HammerNailsLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
    )
    this.ctx.players.forEach((p) => this.fx.set(p.id, { swingAt: -9, result: null, perfect: false, resultAt: -9 }))
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.ctx.players.forEach((p) => this.ctx.sendToPlayers({ prompt: this.logic.hint(p.id), score: '釘平 0 根', locked: false }, [p.id]))
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'swing' || this.over) return
    const power = Number(input.inputData?.power)
    const r = this.logic.swing(input.playerId, power, this.ctx.inputTime(input), this.now)
    if (r.kind === 'ignored') return
    const fx = this.fx.get(input.playerId)!
    fx.swingAt = this.now
    if (r.kind === 'hit') {
      this.ctx.audio.hit()
    } else {
      fx.result = r.kind
      fx.resultAt = this.now
      fx.perfect = r.kind === 'flush' && r.perfect
      if (r.kind === 'bent') {
        this.ctx.audio.fail()
        const id = input.playerId
        this.ctx.after(BEND_COOLDOWN, () => {
          this.logic.endCooldown(id)
          this.queueSend(id)
        })
      } else {
        this.ctx.audio.success()
      }
    }
    this.queueSend(input.playerId)
  }

  /** 手機提示：同一人至少隔 300ms；太快的先排隊，在 update 補送 */
  private queueSend(id: string) {
    const last = this.lastSent.get(id) ?? -9
    if (this.now - last >= SEND_GAP) {
      this.sendHint(id)
    } else {
      this.pendingSend.add(id)
    }
  }

  private sendHint(id: string) {
    this.lastSent.set(id, this.now)
    this.pendingSend.delete(id)
    const b = this.logic.boards.get(id)!
    const fx = this.fx.get(id)!
    let prompt = this.logic.hint(id)
    if (!b.cooling && this.now - fx.resultAt < 0.6) {
      if (fx.result === 'flush') prompt = (fx.perfect ? '✨ 完美釘平！' : '✅ 釘平！') + '　下一根：' + prompt
    }
    this.ctx.sendToPlayers({ prompt, score: `釘平 ${b.flush} 根（完美 ${b.perfect}）` }, [id])
  }

  update(_dt: number, now: number) {
    this.now = now
    if (!this.over && this.logic.isOver(now)) {
      this.over = true
      this.ctx.sendToPlayers({ prompt: '⏰ 時間到！', locked: true })
      this.ctx.end()
    }
    if (!this.over) {
      for (const id of [...this.pendingSend]) {
        if (now - (this.lastSent.get(id) ?? -9) >= SEND_GAP) this.sendHint(id)
      }
    }
    this.render()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#ffd59e', '#f39c5a')
    draw.text(g, '🔨 敲釘子', 40, 47, 40, '#5a2a00', 'left')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    const cells = draw.grid(this.ctx.players.length, 100, 1060)
    this.ctx.players.forEach((p, i) => this.drawBoard(p.id, cells[i]))
  }

  private drawBoard(id: string, cell: ReturnType<typeof draw.grid>[number]) {
    const { g } = this.c
    const p = this.ctx.player(id)!
    const b = this.logic.boards.get(id)!
    const fx = this.fx.get(id)!
    const pad = 14
    const x = cell.x + pad
    const y = cell.y + pad
    const w = cell.w - pad * 2
    const h = cell.h - pad * 2
    // 外框（玩家顏色）
    draw.roundRect(g, x, y, w, h, 26, 'rgba(255,255,255,0.55)', p.hex, 6)
    const s = Math.min(w / 420, h / 420) // 縮放基準
    // 名字與分數
    draw.avatar(g, p, x + 40 * s + 10, y + 40 * s + 8, 28 * s)
    draw.text(g, p.name, x + 80 * s + 16, y + 40 * s + 8, Math.max(18, 30 * s), '#3a1c00', 'left')
    draw.text(g, `🔩 ${b.flush}  ✨ ${b.perfect}`, x + w - 16, y + 40 * s + 8, Math.max(18, 30 * s), '#3a1c00', 'right')

    // 木板
    const boardTop = y + h * 0.68
    const boardH = h * 0.24
    const bx = x + w * 0.08
    const bw = w * 0.84
    draw.roundRect(g, bx, boardTop, bw, boardH, 10, '#b5733a', '#7a4316', 4)
    g.strokeStyle = 'rgba(90,45,10,0.35)'
    g.lineWidth = 2
    for (let k = 1; k < 4; k++) {
      g.beginPath()
      g.moveTo(bx + 8, boardTop + (boardH * k) / 4)
      g.lineTo(bx + bw - 8, boardTop + (boardH * k) / 4 + (k % 2 ? 3 : -3))
      g.stroke()
    }
    // 已釘平的釘頭（最多顯示 12 顆）
    for (let k = 0; k < Math.min(b.flush, 12); k++) {
      const hx = bx + 20 * s + k * ((bw - 40 * s) / 12)
      g.beginPath()
      g.arc(hx + 10 * s, boardTop + boardH * 0.75, 7 * s, 0, Math.PI * 2)
      g.fillStyle = '#9aa3ad'
      g.fill()
    }

    // 釘子
    const nx = x + w * 0.5
    const maxNail = h * 0.36
    const since = this.now - fx.swingAt
    const showBent = fx.result === 'bent' && this.now - fx.resultAt < BEND_COOLDOWN
    const nailH = showBent ? maxNail * 0.5 : (b.remaining / NAIL_HEIGHT) * maxNail
    const nailTop = boardTop - nailH
    g.lineCap = 'round'
    g.strokeStyle = '#8c96a3'
    g.lineWidth = Math.max(6, 12 * s)
    g.beginPath()
    if (showBent) {
      g.moveTo(nx, boardTop)
      g.lineTo(nx, boardTop - nailH * 0.5)
      g.quadraticCurveTo(nx + 6 * s, nailTop, nx + 40 * s, nailTop + 6 * s)
    } else {
      g.moveTo(nx, boardTop)
      g.lineTo(nx, nailTop)
    }
    g.stroke()
    // 釘頭
    if (!showBent) {
      draw.roundRect(g, nx - 22 * s, nailTop - 8 * s, 44 * s, 10 * s, 4, '#6f7883')
      // 剩餘百分比
      draw.text(g, `${this.logic.percentLeft(id)}%`, nx + 70 * s, nailTop + nailH / 2, Math.max(18, 26 * s), '#5a2a00')
    }

    // 槌子：落下動畫（0.25 秒內從抬起 → 敲下 → 抬回）
    const t = since < 0.25 ? since / 0.25 : 1
    const angle = since < 0.25 ? -0.9 + Math.sin(t * Math.PI) * 0.9 : -0.9 // 0 = 水平敲到釘頭
    const pivotX = nx + 160 * s
    const pivotY = nailTop - 20 * s
    g.save()
    g.translate(pivotX, pivotY)
    g.rotate(-angle)
    // 握把
    draw.roundRect(g, -150 * s, -8 * s, 150 * s, 16 * s, 6, '#c8873e', '#6b3d10', 3)
    // 槌頭
    draw.roundRect(g, -185 * s, -32 * s, 50 * s, 64 * s, 8, '#4a4f57', '#24272b', 3)
    g.restore()

    // 敲擊特效
    if (since < 0.2) {
      g.globalAlpha = 1 - since / 0.2
      draw.text(g, '💥', nx, nailTop - 24 * s, 46 * s)
      g.globalAlpha = 1
    }
    const ra = this.now - fx.resultAt
    if (ra < 0.9 && fx.result) {
      const label = fx.result === 'bent' ? '彎掉了！' : fx.perfect ? '完美！' : '釘平！'
      const color = fx.result === 'bent' ? '#d7263d' : fx.perfect ? '#e08a00' : '#1f9d55'
      draw.text(g, label, x + w / 2, y + h * 0.3 - ra * 30, Math.max(28, 56 * s), color)
    }
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 揮動是單次輸入，沒有連續狀態要歸零；斷線的人木板保留目前成績
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '005-hammer-nails',
  thumbnail: '🔨',
  instructions: [
    '把手機當槌子往下揮，敲釘子（也可以改用按住蓄力、放開出手）',
    '釘子快敲平時要輕一點！最後一下太用力會把釘子敲彎，這根不算',
    '力道剛好釘平是「完美」額外加分，30 秒內釘平最多的人獲勝',
  ],
  controller: { type: 'swing', swingDirection: 'down', safetyNotice: true },
  scoring: { unit: '根' },
  create: (ctx) => new HammerNails(ctx),
})
