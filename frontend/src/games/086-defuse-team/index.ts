import { defineGame, draw, teams, type Canvas2D, type ControllerButton, type ControllerState, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { BOMB_COUNT, DefuseLogic, makePuzzle, PENALTY_SEC, WIRES, type TeamState } from './logic'
import { DefuseScene } from './scene3d'

const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥']
const BUTTONS: ControllerButton[] = WIRES.map((w, i) => ({ id: String(i), label: `✂️ 剪${w.name}線`, color: w.color }))

/** 同一支手機 300ms 內最多送一次，太快就合併延後送 */
class PhoneSender {
  private last = new Map<string, number>()
  private pending = new Map<string, ControllerState>()
  constructor(private ctx: GameContext) {}
  send(id: string, state: ControllerState) {
    const merged = { ...(this.pending.get(id) ?? {}), ...state }
    const wait = 300 - (this.ctx.now() - (this.last.get(id) ?? -1e12))
    if (wait <= 0 && !this.pending.has(id)) {
      this.last.set(id, this.ctx.now())
      this.ctx.sendToPlayers(merged, [id])
      return
    }
    const had = this.pending.has(id)
    this.pending.set(id, merged)
    if (!had)
      this.ctx.setTimeout(() => {
        const s = this.pending.get(id)
        this.pending.delete(id)
        if (!s) return
        this.last.set(id, this.ctx.now())
        this.ctx.sendToPlayers(s, [id])
      }, Math.max(0, wait))
  }
}

class DefuseTeam implements MiniGame {
  private logic!: DefuseLogic
  private c!: Canvas2D
  private scene?: DefuseScene
  private now = 0
  private phone!: PhoneSender
  private flash = new Map<string, { at: number; good: boolean; who: string }>() // teamId → 最近一次剪線
  private ended = false

  constructor(private ctx: GameContext) {}

  initialize() {
    const puzzles = Array.from({ length: this.ctx.options?.bombs ?? BOMB_COUNT }, () => makePuzzle(this.ctx.random))
    this.logic = new DefuseLogic(
      this.ctx.players.map((p) => p.id),
      puzzles,
      this.ctx.duration,
      this.ctx.random,
    )
    this.scene = new DefuseScene(this.ctx, this.logic)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents = 'none'
    this.phone = new PhoneSender(this.ctx)
  }

  start() {
    this.logic.teams.forEach((t) => this.sendTeam(t))
  }

  private sendTeam(t: TeamState, extra: ControllerState = {}) {
    t.team.members.forEach((id) => this.sendPlayer(id, extra))
  }

  private sendPlayer(id: string, extra: ControllerState = {}) {
    const t = this.logic.teamOf.get(id)
    if (!t) return
    if (t.finishedAt !== null) {
      this.phone.send(id, { prompt: `🎉 ${this.logic.puzzles.length} 顆全部拆除！`, buttons: BUTTONS, columns: 2, locked: true, score: `${t.team.name}｜完成`, ...extra })
      return
    }
    const clues = this.logic.cluesFor(id)
    const text = clues.length ? clues.map((c, i) => `${CIRCLED[i] ?? '•'}${c}`).join('　') : '（你這顆沒有線索，幫隊友看炸彈）'
    const locked = this.now < t.lockedUntil
    this.phone.send(id, {
      prompt: `💣 第 ${t.bomb + 1} 顆｜你的線索：${text}`,
      buttons: BUTTONS,
      columns: 2,
      enabled: BUTTONS.map((b) => b.id).filter((b) => !t.wrongCuts.some((w) => String(w) === b)),
      locked,
      score: `${t.team.name}｜已拆 ${t.defused} / ${this.logic.puzzles.length}`,
      ...extra,
    })
  }

  private gameTimeOf(input: PlayerInput) {
    const lagSec = Math.max(0, this.ctx.now() - this.ctx.inputTime(input)) / 1000
    return Math.max(0, this.now - Math.min(lagSec, 1))
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press' || this.ended) return
    const t = this.logic.teamOf.get(input.playerId)
    if (!t) return
    const res = this.logic.cut(input.playerId, Number(input.inputData?.id), this.gameTimeOf(input))
    if (res === 'ignored') return
    if (res === 'locked') {
      this.phone.send(input.playerId, { score: `⛔ 罰停中，還有 ${Math.ceil(t.lockedUntil - this.now)} 秒` })
      return
    }
    this.flash.set(t.team.id, { at: this.now, good: res === 'correct', who: input.playerId })
    if (res === 'wrong') {
      this.ctx.audio.fail()
      this.sendTeam(t, { locked: true, score: `💥 剪錯了！全隊罰停 ${PENALTY_SEC} 秒` })
      const bomb = t.bomb
      this.ctx.after(PENALTY_SEC, () => {
        if (!this.ended && t.bomb === bomb && t.finishedAt === null) this.sendTeam(t)
      })
    } else {
      this.ctx.audio.success()
      this.sendTeam(t)
    }
  }

  update(dt: number, now: number) {
    this.now = now
    if (!this.ended && this.logic.isOver(now)) {
      this.ended = true
      this.ctx.sendToPlayers({ prompt: '拆彈結束！', locked: true })
      this.ctx.end()
    }
    if (this.scene?.engine.renderer) this.scene.update(dt, now, this.logic, this.flash)
    this.render()
  }

  // ---------- 繪圖 ----------

  private render() {
    const { g } = this.c
    const active3d = !!this.scene?.engine.renderer
    if (active3d) g.clearRect(0, 0, this.c.width, this.c.height)
    else draw.clear(g, '#2b3a55', '#141b2d')
    // 背景警示斜紋
    g.save()
    g.globalAlpha = 0.07
    for (let x = -1080; x < 1920; x += 120) {
      g.fillStyle = '#ffd23f'
      g.beginPath()
      g.moveTo(x, 1080)
      g.lineTo(x + 60, 1080)
      g.lineTo(x + 1140, 0)
      g.lineTo(x + 1080, 0)
      g.fill()
    }
    g.restore()
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '💣 拆彈小組', 40, 48, 40, '#fff', 'left')
    draw.text(g, '綜合全隊的線索，只有一條線能剪！', 1800, 48, 28, 'rgba(255,255,255,0.75)', 'right')

    const ts = this.logic.teams
    const panelW = ts.length === 1 ? 1200 : 900
    ts.forEach((t, i) => {
      const x = ts.length === 1 ? 360 : 40 + i * 940
      this.drawPanel(g, t, x, 100, panelW, 950, active3d)
    })
  }

  private drawPanel(g: CanvasRenderingContext2D, t: TeamState, x: number, y: number, w: number, h: number, active3d: boolean) {
    const cx = x + w / 2
    draw.roundRect(g, x, y, w, h, 32, 'rgba(255,255,255,0.08)', t.team.color, 6)
    draw.roundRect(g, x, y, w, 80, 32, t.team.color)
    draw.text(g, t.team.name, x + 30, y + 40, 40, '#fff', 'left')
    // 進度
    for (let b = 0; b < this.logic.puzzles.length; b++) {
      const done = b < t.defused
      draw.text(g, done ? '✅' : b === t.bomb ? '💣' : '⚪', x + w - 60 - (this.logic.puzzles.length - 1 - b) * 62, y + 40, 40)
    }

    const p = this.logic.puzzleOf(t)
    const bx = x + 50
    const by = y + 110
    const bw = w - 100
    const bh = 470
    if (!p) {
      const msg = t.finishedAt !== null ? `🎉 全部拆除！${t.finishedAt.toFixed(1)} 秒` : '💥 時間到！'
      draw.roundRect(g, bx, by, bw, bh, 28, 'rgba(0,0,0,0.3)')
      draw.text(g, msg, cx, by + bh / 2, 60, t.finishedAt !== null ? '#7dffb0' : '#ff8a8a')
    } else if (active3d) {
      draw.text(g, `序號 ${p.bomb.serial}`, cx, by + 76, 56, '#ff7474', 'center', 900)
      p.bomb.order.forEach((wire, pos) => {
        const wx = bx + 80 + ((bw - 160) / 3) * pos
        draw.text(g, `${pos + 1}`, wx, by + bh - 10, 30, '#ffffff')
        if (t.wrongCuts.includes(wire)) draw.text(g, '✂️', wx+35, by+290, 32)
      })
      if (this.now < t.lockedUntil) {
        draw.roundRect(g, cx-260, by+220, 520, 82, 20, 'rgba(135,15,25,0.85)')
        draw.text(g, `剪錯！罰停 ${(t.lockedUntil-this.now).toFixed(1)} 秒`, cx, by+261, 38, '#fff')
      }
    } else {
      // 炸彈外殼
      draw.roundRect(g, bx, by, bw, bh, 28, '#3d4452', '#11151d', 8)
      for (const [sx, sy] of [
        [bx + 24, by + 24],
        [bx + bw - 24, by + 24],
        [bx + 24, by + bh - 24],
        [bx + bw - 24, by + bh - 24],
      ]) {
        g.beginPath()
        g.arc(sx, sy, 9, 0, Math.PI * 2)
        g.fillStyle = '#8a93a6'
        g.fill()
      }
      // 序號顯示器
      draw.roundRect(g, cx - 190, by + 30, 380, 90, 16, '#0b0f0b', '#5a6', 4)
      const blink = Math.floor(this.now * 2) % 2 === 0
      draw.text(g, `序號 ${p.bomb.serial}`, cx, by + 76, 56, blink ? '#ff3b3b' : '#ff6b6b', 'center', 900)
      // 端子
      const topY = by + 160
      const botY = by + bh - 60
      draw.roundRect(g, bx + 40, topY - 20, bw - 80, 26, 10, '#222833')
      draw.roundRect(g, bx + 40, botY - 6, bw - 80, 26, 10, '#222833')
      const gap = (bw - 160) / 3
      p.bomb.order.forEach((wire, pos) => {
        const wx = bx + 80 + gap * pos
        const cut = t.wrongCuts.includes(wire)
        g.lineCap = 'round'
        g.strokeStyle = WIRES[wire].color
        g.lineWidth = 18
        const wave = (yy: number) => wx + Math.sin((yy - topY) / 40 + pos) * 18
        g.beginPath()
        const midY = (topY + botY) / 2
        for (let yy = topY; yy <= botY; yy += 6) {
          if (cut && yy > midY - 22 && yy < midY + 22) {
            g.stroke()
            g.beginPath()
            continue
          }
          if (yy === topY) g.moveTo(wave(yy), yy)
          else g.lineTo(wave(yy), yy)
        }
        g.stroke()
        if (cut) draw.text(g, '✂️', wave(midY) + 40, midY, 40)
        draw.text(g, `${pos + 1}`, wx, botY + 50, 30, 'rgba(255,255,255,0.8)')
      })
      // 罰停
      if (this.now < t.lockedUntil) {
        g.fillStyle = 'rgba(255,40,40,0.35)'
        g.beginPath()
        g.roundRect(bx, by, bw, bh, 28)
        g.fill()
        draw.text(g, `⛔ 剪錯！罰停 ${(t.lockedUntil - this.now).toFixed(1)} 秒`, cx, by + bh / 2, 56, '#fff')
      }
    }

    // 最近一次剪線
    const f = this.flash.get(t.team.id)
    if (f && this.now - f.at < 2) {
      const who = this.ctx.player(f.who)?.name ?? ''
      draw.text(g, f.good ? `✅ ${who} 剪對了！` : `💥 ${who} 剪錯了`, cx, y + 620, 40, f.good ? '#7dffb0' : '#ff8a8a')
    } else {
      draw.text(g, '左數第 1～4 條，看手機上的線索並互相說明', cx, y + 620, 28, 'rgba(255,255,255,0.7)')
    }

    // 隊員
    const ms = t.team.members
    const cols = Math.min(4, ms.length)
    const cw = (w - 60) / cols
    ms.forEach((id, k) => {
      const pl = this.ctx.player(id)
      if (!pl) return
      const mx = x + 30 + cw * (k % cols) + cw / 2
      const my = y + 720 + Math.floor(k / cols) * 120
      if (!active3d) draw.avatar(g, pl, mx, my, 40)
      draw.text(g, pl.name, mx, active3d ? my + 116 : my + 62, 26, t.active.has(id) ? '#fff' : 'rgba(255,255,255,0.4)', 'center', 800, cw - 12)
      const n = (t.clues.get(id) ?? []).length
      if (p && n) draw.text(g, `📜×${n}`, mx + 52, my - 30, 22, '#ffd23f')
    })
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    // 斷線的人手上的線索重新分給同隊還在線上的人
    const t = this.logic.setActive(playerId, false)
    if (t && !this.ended) this.sendTeam(t)
  }

  onPlayerReconnected(playerId: string) {
    const t = this.logic.setActive(playerId, true)
    if (t && !this.ended) this.sendTeam(t)
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return {
      scores: this.logic.scores(),
      teams: teams.teamMap(this.logic.teams.map((t) => t.team)),
      details: this.logic.details(),
    }
  }

  destroy() { this.scene?.dispose() }
}

export default defineGame({
  gameId: '086-defuse-team',
  thumbnail: '💣',
  instructions: [
    '每顆炸彈有 4 條彩色線，規則手冊被拆給隊員：每人手機上的線索都不一樣',
    '把自己的線索唸給隊友聽，綜合全部線索只會剩一條線能剪',
    `任何隊員按「剪 X 線」就作答：剪錯全隊罰停 ${PENALTY_SEC} 秒；全部拆完或時間到比拆除數，同數比速度`,
  ],
  controller: { type: 'multi-button', buttons: BUTTONS, columns: 2 },
  scoring: { unit: '分' },
  create: (ctx) => new DefuseTeam(ctx),
})
