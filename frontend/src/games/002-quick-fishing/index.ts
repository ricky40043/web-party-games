import { defineGame, draw, type Canvas2D, type ControllerState, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { QuickFishingLogic, ROUNDS, WINDOW_MS, type Entry } from './logic'

const MIN_SEND_MS = 300

/** 手機狀態節流：同一人至少間隔 300ms，期間的更新合併成最新的一筆 */
class PhoneSender {
  private pending = new Map<string, ControllerState>()
  private last = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  queue(state: ControllerState, targets = this.ctx.players.map((p) => p.id)) {
    targets.forEach((id) => this.pending.set(id, { ...(this.pending.get(id) ?? {}), ...state }))
  }

  flush(nowMs: number) {
    const groups = new Map<string, { state: ControllerState; ids: string[] }>()
    this.pending.forEach((state, id) => {
      if (nowMs - (this.last.get(id) ?? -Infinity) < MIN_SEND_MS) return
      const key = JSON.stringify(state)
      const g = groups.get(key) ?? { state, ids: [] }
      g.ids.push(id)
      groups.set(key, g)
    })
    groups.forEach(({ state, ids }) => {
      ids.forEach((id) => {
        this.pending.delete(id)
        this.last.set(id, nowMs)
      })
      this.ctx.sendToPlayers(state, ids)
    })
  }
}

class QuickFishing implements MiniGame {
  private logic!: QuickFishingLogic
  private c!: Canvas2D
  private phone!: PhoneSender
  private now = 0
  private started = false
  private catchAt = new Map<string, number>() // 釣到魚的遊戲時間，用來畫魚跳出水面

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new QuickFishingLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )
    this.c = this.ctx.createCanvas()
    this.phone = new PhoneSender(this.ctx)
    this.render()
  }

  start() {
    this.started = true
    this.logic.start(this.ctx.gameTime())
    this.now = this.ctx.gameTime()
    this.sendWaitPrompt()
  }

  private sendWaitPrompt() {
    this.phone.queue({ prompt: `第 ${this.logic.round + 1} / ${ROUNDS} 輪：盯著浮標，看到「！」再拉竿`, locked: false })
    this.ctx.players.forEach((p) => this.phone.queue({ score: `${this.logic.totals.get(p.id)!.points} 分` }, [p.id]))
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || input.inputType !== 'press') return
    const id = input.playerId
    const out = this.logic.press(id, this.ctx.inputTime(input))
    if (out === 'early') {
      this.ctx.audio.fail()
      this.phone.queue({ prompt: '太早了！魚被嚇跑了 💨', locked: true }, [id])
    } else if (out === 'caught') {
      this.ctx.audio.hit()
      this.catchAt.set(id, this.now)
      this.phone.queue({ prompt: `🐟 釣到了！${this.logic.entries.get(id)!.reaction} ms`, locked: true }, [id])
    } else if (out === 'late') {
      this.phone.queue({ prompt: '太慢了，魚溜走了…', locked: true }, [id])
    }
  }

  update(_dt: number, now: number) {
    this.now = now
    if (this.started) {
      const ev = this.logic.tick(now, this.ctx.now())
      if (ev === 'bite') {
        this.ctx.audio.beep(1320, 0.12, 'square', 0.35)
        this.ctx.audio.whoosh()
        const waiting = [...this.logic.entries].filter(([, e]) => e.status === 'none').map(([id]) => id)
        if (waiting.length) this.phone.queue({ prompt: '！！ 拉竿！', locked: false }, waiting)
      } else if (ev === 'result') {
        if (this.logic.fastest()) this.ctx.audio.success()
        else this.ctx.audio.fail()
        this.logic.entries.forEach((e, id) => {
          const t = this.logic.totals.get(id)!
          this.phone.queue({ prompt: `第 ${this.logic.round + 1} 輪：${this.entryLabel(e)}`, locked: true, score: `${t.points} 分` }, [id])
        })
      } else if (ev === 'next') {
        this.catchAt.clear()
        this.sendWaitPrompt()
      } else if (ev === 'done') {
        this.phone.queue({ prompt: '收竿！看看誰釣最多 🎣', locked: true })
        this.ctx.end()
      }
      this.phone.flush(this.ctx.now())
    }
    this.render()
  }

  private entryLabel(e: Entry) {
    if (e.status === 'caught') return `🐟 ${e.reaction} ms　+${e.points}`
    if (e.status === 'early') return '太早了 💨'
    return '沒釣到'
  }

  private render() {
    const { g } = this.c
    const t = this.now
    const phase = this.logic.phase
    // 天空
    draw.clear(g, '#7fd8ff', '#bdeeff')
    g.fillStyle = '#fff6a8'
    g.beginPath()
    g.arc(1700, 190, 70, 0, Math.PI * 2)
    g.fill()
    // 水面
    const waterTop = 500
    const grad = g.createLinearGradient(0, waterTop, 0, draw.H)
    grad.addColorStop(0, '#2fb6e8')
    grad.addColorStop(1, '#1257a6')
    g.fillStyle = grad
    g.fillRect(0, waterTop, draw.W, draw.H - waterTop)
    g.strokeStyle = 'rgba(255,255,255,0.35)'
    g.lineWidth = 4
    for (let row = 0; row < 6; row++) {
      const y = waterTop + 40 + row * 95
      g.beginPath()
      for (let x = 0; x <= draw.W; x += 40) {
        const yy = y + Math.sin(x / 90 + t * 1.6 + row) * 8
        if (x === 0) g.moveTo(x, yy)
        else g.lineTo(x, yy)
      }
      g.stroke()
    }
    // 碼頭
    draw.roundRect(g, -20, waterTop - 40, draw.W + 40, 46, 8, '#a8693a', '#7a4620', 4)

    draw.timerBar(g, this.ctx.duration - t, this.ctx.duration)
    const roundNo = Math.min(this.logic.round + 1, ROUNDS)
    draw.text(g, `第 ${roundNo} / ${ROUNDS} 輪`, 40, 46, 38, '#0d3b66', 'left')

    // 中央大字
    if (phase === 'bite') {
      const pulse = 1 + Math.sin((t - this.logic.phaseStart) * 30) * 0.06
      draw.text(g, '！', 960, 250, 230 * pulse, '#ff3b3b', 'center', 900)
    } else if (phase === 'wait' && this.started) {
      draw.text(g, '嘘…等魚上鉤', 960, 240, 64, 'rgba(13,59,102,0.75)')
    } else if (phase === 'result' || phase === 'done') {
      const f = this.logic.fastest()
      const p = f && this.ctx.player(f.id)
      draw.roundRect(g, 520, 170, 880, 150, 30, 'rgba(255,255,255,0.85)', '#ffc12e', 6)
      if (p) draw.text(g, `⚡ 最快：${p.name}　${f!.reaction} ms`, 960, 245, 60, '#0d3b66')
      else draw.text(g, '這一輪沒人釣到魚', 960, 245, 60, '#0d3b66')
    } else if (!this.started) {
      draw.text(g, '看到「！」再拉竿', 960, 240, 64, 'rgba(13,59,102,0.75)')
    }

    // 每位玩家一根釣竿（平行欄位）
    const n = this.ctx.players.length
    const colW = draw.W / n
    const size = Math.min(48, colW * 0.2)
    this.ctx.players.forEach((p, i) => {
      const cx = colW * i + colW / 2
      const e = this.logic.entries.get(p.id)!
      const total = this.logic.totals.get(p.id)!
      // 人
      const ay = waterTop - 40 - size
      draw.avatar(g, p, cx - colW * 0.18, ay, size)
      // 釣竿與線
      const tipX = cx + colW * 0.22
      const tipY = waterTop - 170
      g.strokeStyle = '#6b3d14'
      g.lineWidth = 8
      g.lineCap = 'round'
      g.beginPath()
      g.moveTo(cx - colW * 0.18 + size * 0.6, ay)
      g.lineTo(tipX, tipY)
      g.stroke()
      // 浮標
      const bobX = tipX
      let bobY = 700 + Math.sin(t * 2.4 + i * 1.3) * 6
      if (phase === 'bite' && e.status === 'none') bobY += 22 + Math.sin(t * 40) * 10
      g.strokeStyle = 'rgba(255,255,255,0.9)'
      g.lineWidth = 2
      g.beginPath()
      g.moveTo(tipX, tipY)
      g.lineTo(bobX, bobY - 22)
      g.stroke()
      g.fillStyle = '#ffffff'
      g.beginPath()
      g.arc(bobX, bobY, 20, 0, Math.PI)
      g.fill()
      g.fillStyle = '#ff4d4d'
      g.beginPath()
      g.arc(bobX, bobY, 20, Math.PI, Math.PI * 2)
      g.fill()
      if (phase === 'bite' && e.status === 'none') draw.text(g, '！', bobX, bobY - 80, 72, '#ff3b3b', 'center', 900)
      // 釣到的魚跳出水面
      const caughtAt = this.catchAt.get(p.id)
      if (e.status === 'caught' && caughtAt !== undefined) {
        const k = Math.min(1, (t - caughtAt) / 0.5)
        draw.text(g, '🐟', bobX, bobY - 30 - Math.sin(k * Math.PI * 0.85) * 160 - k * 40, 80)
      }
      // 名字
      draw.text(g, p.name, cx, waterTop + 40, Math.min(34, colW * 0.13), '#fff')
      // 本輪狀態
      let label = ''
      let color = '#fff'
      if (e.status === 'early') {
        label = '太早了 💨'
        color = '#ffd1d1'
      } else if (e.status === 'caught') {
        label = phase === 'bite' ? `${e.reaction} ms` : `${e.reaction} ms +${e.points}`
        color = '#fff3a0'
      } else if (e.status === 'miss') label = '沒釣到'
      if (label) draw.text(g, label, cx, 830, Math.min(40, colW * 0.15), color)
      // 總分
      draw.roundRect(g, cx - colW * 0.4, 930, colW * 0.8, 100, 22, p.hex)
      draw.text(g, `${total.points} 分`, cx, 966, Math.min(44, colW * 0.17), '#fff')
      draw.text(g, `🐟 × ${total.fish}`, cx, 1006, Math.min(28, colW * 0.12), 'rgba(255,255,255,0.9)')
    })
    if (phase === 'bite') {
      const left = Math.max(0, WINDOW_MS / 1000 - (t - this.logic.phaseStart))
      draw.text(g, `${left.toFixed(1)} 秒內拉竿！`, 960, 400, 40, '#d62828')
    }
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 單鍵反應遊戲沒有連續狀態；斷線的人這輪就是沒釣到
  }

  getResult() {
    if (!this.logic.isOver()) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '002-quick-fishing',
  thumbnail: '🎣',
  instructions: [
    `共 ${ROUNDS} 輪，盯著大螢幕上的浮標`,
    '出現大大的「！」時馬上按手機按鈕拉竿',
    '太早按會嚇跑魚，這輪 0 分',
    '每輪最快 5 分、第二 3 分、其他有釣到 1 分',
  ],
  controller: { type: 'single-button', label: '拉竿！' },
  scoring: { unit: '分' },
  create: (ctx) => new QuickFishing(ctx),
})
