import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { BasketShotLogic, MAKE_HALF, RIM_EXTRA, SWISH_HALF, type Shot, type ShotKind } from './logic'

const FLIGHT = 0.6 // 球飛到籃框高度的秒數
const AFTER = 0.45 // 進籃或落地的秒數

const LABEL: Record<ShotKind, string> = {
  swish: '空心！+3',
  make: '進了！+2',
  'rim-in': '擦框滾進 +2',
  'rim-out': '擦框彈出…',
  short: '太近了',
  long: '太遠了',
}
const PHONE: Record<ShotKind, string> = {
  swish: '🏀 空心！+3 分',
  make: '🏀 進了！+2 分',
  'rim-in': '🏀 擦框滾進！+2 分',
  'rim-out': '😣 擦框彈出，差一點點',
  short: '⬇️ 太近了，力道加大一點',
  long: '⬆️ 太遠了，力道小一點',
}

type Cell = ReturnType<typeof draw.grid>[number]

class BasketShot implements MiniGame {
  private logic!: BasketShotLogic
  private c!: Canvas2D
  private now = 0
  private shownIdeal = 0.625

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new BasketShotLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )
    this.shownIdeal = this.logic.idealAt(0)
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.ctx.sendToPlayers({ prompt: '往上揮投籃！看大螢幕的理想力道條', locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'swing') return
    const power = Number(input.inputData?.power ?? 0)
    const shot = this.logic.shoot(input.playerId, power, this.ctx.inputTime(input), this.now)
    if (!shot) return
    this.ctx.audio.whoosh()
    this.ctx.after(FLIGHT, () => {
      if (shot.points > 0) this.ctx.audio.success()
      else if (shot.kind === 'rim-out') this.ctx.audio.hit()
      else this.ctx.audio.fail()
    })
    // 出手後至少冷卻 1 秒，同一人訊息頻率自然 ≥ 1 秒
    const s = this.logic.shooters.get(input.playerId)!
    this.ctx.sendToPlayers({ prompt: `${PHONE[shot.kind]}（共 ${s.score} 分）` }, [input.playerId])
  }

  update(dt: number, now: number) {
    this.now = now
    const target = this.logic.idealAt(now)
    this.shownIdeal += (target - this.shownIdeal) * Math.min(1, dt * 4)
    if (this.logic.isOver(now)) this.ctx.end()
    this.render()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#ffd27a', '#ff7b54')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    const until = this.logic.nextShiftAt(this.now) - this.now
    const moving = Math.abs(this.shownIdeal - this.logic.idealAt(this.now)) > 0.003
    draw.text(g, moving ? '🏀 籃框移動中！' : `🏀 籃框 ${Math.ceil(until)} 秒後移動`, 960, 100, 34, '#fff')
    const cells = draw.grid(this.ctx.players.length, 130, 1060)
    this.ctx.players.forEach((p, i) => this.drawCourt(cells[i], p))
  }

  private drawCourt(cell: Cell, p: GameContext['players'][number]) {
    const { g } = this.c
    const s = this.logic.shooters.get(p.id)!
    draw.roundRect(g, cell.x + 10, cell.y + 10, cell.w - 20, cell.h - 20, 26, '#fff4e0', p.hex, 6)
    // 木地板
    const floorY = cell.y + cell.h * 0.74
    draw.roundRect(g, cell.x + 16, floorY, cell.w - 32, cell.h * 0.08, 8, '#d9944b')
    // 名字、分數
    const fs = Math.min(32, cell.h * 0.065)
    draw.text(g, p.name, cell.x + 34, cell.y + 44, fs, '#5a2d0c', 'left')
    draw.text(g, `${s.score} 分`, cell.x + cell.w - 34, cell.y + 44, fs * 1.2, '#d6336c', 'right')

    // 距離對應：力道 0 在投手腳下，力道 1 在場地右端
    const sx = cell.x + cell.w * 0.12
    const span = cell.w * 0.78
    const xOf = (power: number) => sx + span * power
    const hoopY = cell.y + cell.h * 0.34
    const hoopX = xOf(this.shownIdeal)
    const rimHalf = Math.max(14, span * MAKE_HALF)
    const ballR = Math.max(9, Math.min(20, cell.h * 0.035))

    // 籃架
    g.fillStyle = '#7a7a7a'
    g.fillRect(hoopX + rimHalf + 6, hoopY - cell.h * 0.14, 8, floorY - hoopY + cell.h * 0.14)
    draw.roundRect(g, hoopX + rimHalf - 2, hoopY - cell.h * 0.16, 10, cell.h * 0.14, 3, '#fff', '#555', 2)
    // 籃網
    g.strokeStyle = 'rgba(255,255,255,0.9)'
    g.lineWidth = 2
    for (let k = 0; k <= 4; k++) {
      const x0 = hoopX - rimHalf + (rimHalf * 2 * k) / 4
      g.beginPath()
      g.moveTo(x0, hoopY)
      g.lineTo(hoopX + (x0 - hoopX) * 0.55, hoopY + cell.h * 0.1)
      g.stroke()
    }
    // 籃框
    g.strokeStyle = '#ff5a1f'
    g.lineWidth = 6
    g.beginPath()
    g.moveTo(hoopX - rimHalf, hoopY)
    g.lineTo(hoopX + rimHalf, hoopY)
    g.stroke()

    // 投手
    const avR = Math.min(40, cell.h * 0.08)
    draw.avatar(g, p, sx, floorY - avR, avR)

    // 球
    const shot = s.last
    const since = shot ? this.now - shot.at : 99
    if (shot && since < FLIGHT + AFTER) {
      const pos = this.ballPos(shot, since, sx, floorY - avR * 2.2, xOf, hoopX, hoopY, floorY - ballR, cell.h * 0.3)
      this.drawBall(pos.x, pos.y, ballR)
      if (since > FLIGHT * 0.8) {
        const col = shot.points === 3 ? '#ffb000' : shot.points > 0 ? '#2fbf71' : '#e03131'
        draw.text(g, LABEL[shot.kind], hoopX, hoopY - cell.h * 0.2, Math.min(40, cell.h * 0.085), col)
      }
    } else {
      // 手上的球
      this.drawBall(sx + avR * 0.9, floorY - avR * 2.1, ballR)
    }

    // 理想力道提示條
    const barY = cell.y + cell.h * 0.86
    const barH = Math.max(12, cell.h * 0.045)
    const bx0 = cell.x + cell.w * 0.08
    const bw = cell.w * 0.84
    const bxOf = (v: number) => bx0 + bw * Math.max(0, Math.min(1, v))
    draw.roundRect(g, bx0, barY, bw, barH, barH / 2, 'rgba(0,0,0,0.18)')
    const band = (half: number, color: string) => {
      g.fillStyle = color
      g.fillRect(bxOf(this.shownIdeal - half), barY, bxOf(this.shownIdeal + half) - bxOf(this.shownIdeal - half), barH)
    }
    band(MAKE_HALF + RIM_EXTRA, 'rgba(255,170,60,0.7)')
    band(MAKE_HALF, 'rgba(47,191,113,0.9)')
    band(SWISH_HALF, '#ffd43b')
    if (shot) {
      const mx = bxOf(shot.power)
      g.fillStyle = '#1b1340'
      g.beginPath()
      g.moveTo(mx, barY - 2)
      g.lineTo(mx - 9, barY - 16)
      g.lineTo(mx + 9, barY - 16)
      g.closePath()
      g.fill()
    }
    draw.text(g, `理想力道　命中 ${s.made}/${s.attempts}`, cell.cx, barY + barH + Math.min(22, cell.h * 0.05), Math.min(22, cell.h * 0.045), '#5a2d0c')
  }

  /** 球的位置：先飛到籃框高度（拋物線），之後進籃往下、彈框往外、沒進就落地 */
  private ballPos(
    shot: Shot,
    t: number,
    sx: number,
    sy: number,
    xOf: (v: number) => number,
    hoopX: number,
    hoopY: number,
    floorY: number,
    arc: number,
  ) {
    const tx = shot.points > 0 ? hoopX : xOf(shot.power)
    if (t <= FLIGHT) {
      const u = t / FLIGHT
      return { x: draw.lerp(sx, tx, u), y: draw.lerp(sy, hoopY, u) - Math.sin(Math.PI * u) * arc }
    }
    const v = Math.min(1, (t - FLIGHT) / AFTER)
    if (shot.points > 0) return { x: tx, y: draw.lerp(hoopY, floorY, v) }
    if (shot.kind === 'rim-out') {
      const dir = shot.power < shot.ideal ? -1 : 1
      return { x: tx + dir * v * arc * 0.6, y: hoopY - Math.sin(Math.PI * v) * arc * 0.4 + v * v * (floorY - hoopY) }
    }
    const dx = (tx - sx) * 0.25
    return { x: tx + dx * v, y: draw.lerp(hoopY, floorY, v * v) }
  }

  private drawBall(x: number, y: number, r: number) {
    const { g } = this.c
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fillStyle = '#f76707'
    g.fill()
    g.strokeStyle = '#7a2e00'
    g.lineWidth = 2
    g.stroke()
    g.beginPath()
    g.moveTo(x - r, y)
    g.lineTo(x + r, y)
    g.moveTo(x, y - r)
    g.lineTo(x, y + r)
    g.stroke()
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 投籃是離散輸入，沒有需要歸零的連續狀態
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '028-basket-shot',
  thumbnail: '🏀',
  instructions: [
    '手機往上揮動投籃（或按住按鈕蓄力、放開出手），力道決定球飛多遠',
    '力道落在黃色區塊是空心 3 分、綠色區塊 2 分，橘色擦框有一半機會滾進',
    '籃框每 5 秒會移動一點，看大螢幕的理想力道條調整；每次出手後冷卻 1 秒，總分高者勝',
  ],
  controller: { type: 'swing', swingDirection: 'up', safetyNotice: true },
  scoring: { unit: '分' },
  create: (ctx) => new BasketShot(ctx),
})
