import { defineGame, draw, type Canvas2D, type ControllerState, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { FINISH, makeSchedule, RedLightLogic, type Light } from './logic'

const LIGHT_COLOR: Record<Light, string> = { green: '#2ee66b', yellow: '#ffd21f', red: '#ff3b3b' }
const LIGHT_TEXT: Record<Light, string> = { green: '綠燈 走！', yellow: '黃燈 小心', red: '紅燈 停！' }

class RedLight implements MiniGame {
  private logic!: RedLightLogic
  private c!: Canvas2D
  private now = 0
  private offsetMs = 0 // 伺服器時鐘 ms − 遊戲時間 ms，用來把輸入時間換算成遊戲時間
  private light: Light = 'green'
  private bump = new Map<string, number>()
  private penaltyAt = new Map<string, number>()
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new RedLightLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      makeSchedule(this.ctx.random, this.ctx.duration + 5),
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.offsetMs = this.ctx.now() - this.ctx.gameTime() * 1000
    this.ctx.sendToPlayers({ prompt: '看大螢幕的燈號！綠燈才按', score: `0 / ${FINISH} 步`, locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    const id = input.playerId
    const pressAt = (this.ctx.inputTime(input) - this.offsetMs) / 1000
    const out = this.logic.press(id, pressAt, this.now)
    if (out === 'ignored' || out === 'grace') return
    const w = this.logic.walkers.get(id)!
    if (out === 'penalty') {
      this.penaltyAt.set(id, this.now)
      this.ctx.audio.fail()
      this.queue(id, { prompt: '🔴 紅燈還按！退回起點', score: `0 / ${FINISH} 步` })
    } else if (out === 'finish') {
      this.ctx.audio.success()
      this.pending.delete(id)
      this.ctx.sendToPlayers({ prompt: `🏁 抵達終點！${w.finishedAt!.toFixed(2)} 秒`, score: `${FINISH} / ${FINISH} 步`, locked: true }, [id])
    } else {
      this.bump.set(id, this.now)
      this.queue(id, { prompt: '看大螢幕的燈號！綠燈才按', score: `${w.steps} / ${FINISH} 步` })
    }
  }

  /** 手機更新節流：同一人最多每 300ms 一次，期間的變化合併 */
  private queue(id: string, state: ControllerState) {
    this.pending.set(id, { ...this.pending.get(id), ...state })
    this.flush(id)
  }

  private flush(id: string) {
    const st = this.pending.get(id)
    if (!st) return
    if (this.now - (this.lastSent.get(id) ?? -1) < 0.3) return
    this.pending.delete(id)
    this.lastSent.set(id, this.now)
    this.ctx.sendToPlayers(st, [id])
  }

  update(_dt: number, now: number) {
    this.now = now
    if (now > 0) this.offsetMs = this.ctx.now() - now * 1000
    const light = this.logic.lightAt(now)
    if (light !== this.light) {
      this.light = light
      if (light === 'green') this.ctx.audio.beep(880, 0.15, 'square', 0.2)
      else if (light === 'yellow') this.ctx.audio.beep(600, 0.1, 'square', 0.15)
      else this.ctx.audio.beep(220, 0.3, 'sawtooth', 0.2)
    }
    this.pending.forEach((_s, id) => this.flush(id))
    if (this.logic.isOver(now)) this.ctx.end()
    this.render()
  }

  private render() {
    const { g } = this.c
    const bg = { green: ['#bff7cf', '#5fc27e'], yellow: ['#fff3b8', '#e6c443'], red: ['#ffc9c9', '#d86a6a'] }[this.light]
    draw.clear(g, bg[0], bg[1])
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)

    // 左側紅綠燈
    draw.roundRect(g, 40, 120, 260, 720, 40, '#2b2b36', '#111', 6)
    ;(['red', 'yellow', 'green'] as Light[]).forEach((l, i) => {
      const on = l === this.light
      g.beginPath()
      g.arc(170, 240 + i * 230, 95, 0, Math.PI * 2)
      g.fillStyle = on ? LIGHT_COLOR[l] : 'rgba(255,255,255,0.12)'
      if (on) {
        g.shadowColor = LIGHT_COLOR[l]
        g.shadowBlur = 60
      }
      g.fill()
      g.shadowBlur = 0
    })
    draw.text(g, LIGHT_TEXT[this.light], 170, 920, 54, '#1b1b1b')
    draw.text(g, `目標 ${FINISH} 步`, 170, 1000, 34, '#1b1b1b')

    // 右側跑道
    const lanes = draw.lanes(this.ctx.players.length, 100, 1060)
    const startX = 560
    const endX = 1800
    this.ctx.players.forEach((p, i) => {
      const lane = lanes[i]
      const w = this.logic.walkers.get(p.id)!
      draw.roundRect(g, 340, lane.top + 6, endX - 340 + 90, lane.h - 12, 18, i % 2 ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.4)')
      g.fillStyle = '#fff'
      g.fillRect(startX - 30, lane.top + 10, 6, lane.h - 20)
      for (let k = 0; k < Math.max(2, Math.floor((lane.h - 20) / 20)); k++) {
        g.fillStyle = k % 2 ? '#222' : '#fff'
        g.fillRect(endX + 20, lane.top + 10 + k * 20, 20, Math.min(20, lane.top + lane.h - 10 - (lane.top + 10 + k * 20)))
      }
      draw.text(g, p.name, 360, lane.y, Math.min(32, lane.h * 0.3), '#1b1b1b', 'left')
      const x = startX + (endX - startX) * Math.min(1, w.steps / FINISH)
      const since = this.now - (this.bump.get(p.id) ?? -9)
      const hop = since < 0.12 ? Math.sin((since / 0.12) * Math.PI) * lane.h * 0.15 : 0
      const pen = this.now - (this.penaltyAt.get(p.id) ?? -9)
      const shake = pen < 0.5 ? Math.sin(pen * 60) * 8 : 0
      draw.avatar(g, p, x + shake, lane.y - hop, Math.min(40, lane.h * 0.34))
      if (pen < 1) draw.text(g, '退回起點！', x + 70, lane.y - lane.h * 0.25, Math.min(30, lane.h * 0.28), '#c00000', 'left')
      const label = w.finishedAt !== null ? `🏁 ${w.finishedAt.toFixed(2)}s` : `${w.steps}`
      draw.text(g, label, endX + 30, lane.y + lane.h * 0.3, Math.min(26, lane.h * 0.24), '#1b1b1b', 'right')
    })
  }

  pause() {}
  resume() {
    this.offsetMs = this.ctx.now() - this.ctx.gameTime() * 1000
  }
  onPlayerDisconnected() {
    // 單鍵遊戲沒有連續狀態，斷線的人停在原地
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '017-red-light',
  thumbnail: '🚦',
  instructions: [
    '看大螢幕的紅綠燈：綠燈（和黃燈）時每按一下前進一步',
    '紅燈時還在按就退回起點！黃燈代表快變紅了',
    `先走完 ${FINISH} 步的人獲勝，時間到則比誰走最遠`,
  ],
  controller: { type: 'single-button', label: '走！' },
  scoring: { unit: '步' },
  create: (ctx) => new RedLight(ctx),
})
