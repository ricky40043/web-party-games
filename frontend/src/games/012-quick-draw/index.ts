import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { fallbackHoldMs, makeWaits, QuickDrawLogic, ROUNDS, type Phase } from './logic'

class QuickDraw implements MiniGame {
  private logic!: QuickDrawLogic
  private c!: Canvas2D
  private now = 0
  /** 每人最近一次揮動的遊戲時間（畫拔槍動畫） */
  private shotAt = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new QuickDrawLogic(
      this.ctx.players.map((p) => p.id),
      makeWaits(this.ctx.random),
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.ctx.sendToPlayers({ prompt: `第 1 / ${ROUNDS} 輪：預備…別動！`, score: '0 分', locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'swing') return
    const r = this.logic.swing(input.playerId, this.ctx.inputTime(input), fallbackHoldMs(input.inputData))
    if (!r) return
    if (r === 'false-start') {
      this.ctx.audio.fail()
      this.ctx.sendToPlayers({ prompt: '💥 偷跑！這輪出局', locked: true }, [input.playerId])
    } else {
      this.shotAt.set(input.playerId, this.now)
      this.ctx.audio.hit()
      const ms = this.logic.players.get(input.playerId)!.reactMs!
      this.ctx.sendToPlayers({ prompt: `🔫 砰！${ms} ms`, locked: true }, [input.playerId])
    }
  }

  update(_dt: number, now: number) {
    this.now = now
    const changed = this.logic.tick(now, this.ctx.now())
    if (changed) this.onPhase(changed)
    if (this.logic.isOver()) this.ctx.end()
    this.render()
  }

  private onPhase(phase: Phase) {
    const round = this.logic.round + 1
    if (phase === 'draw') {
      this.ctx.audio.beep(1200, 0.25, 'square', 0.5)
      this.ctx.sendToPlayers({ prompt: '🔫 拔槍！快揮！', locked: false })
    } else if (phase === 'wait') {
      this.shotAt.clear()
      this.ctx.audio.tick()
      this.ctx.players.forEach((p) => {
        const pts = this.logic.players.get(p.id)!.points
        this.ctx.sendToPlayers({ prompt: `第 ${round} / ${ROUNDS} 輪：預備…別動！`, score: `${pts} 分`, locked: false }, [p.id])
      })
    } else if (phase === 'result') {
      this.ctx.players.forEach((p) => {
        const o = this.logic.lastResults[p.id]
        const pts = this.logic.players.get(p.id)!.points
        const msg =
          o?.kind === 'react' ? `第 ${o.rank} 名 +${o.points} 分（${o.ms} ms）` : o?.kind === 'false-start' ? '偷跑 0 分' : '沒拔槍 0 分'
        this.ctx.sendToPlayers({ prompt: msg, score: `${pts} 分`, locked: true }, [p.id])
      })
    } else if (phase === 'done') {
      this.ctx.sendToPlayers({ prompt: '對決結束！', locked: true })
    }
  }

  private render() {
    const { g } = this.c
    const phase = this.logic.phase
    const sinceDraw = phase === 'draw' ? this.now - this.logic.phaseStart : 99
    // 沙漠背景：信號出現的瞬間閃白
    draw.clear(g, phase === 'draw' && sinceDraw < 0.12 ? '#fff6d6' : '#ffb35c', '#d9844a')
    g.fillStyle = '#c56a35'
    g.fillRect(0, 760, 1920, 320)
    g.fillStyle = '#ffe08a'
    g.beginPath()
    g.arc(1650, 200, 90, 0, Math.PI * 2)
    g.fill()
    draw.text(g, '🌵', 120, 700, 140)
    draw.text(g, '🌵', 1800, 720, 110)
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, `第 ${Math.min(ROUNDS, this.logic.round + 1)} / ${ROUNDS} 輪`, 40, 46, 36, '#4a2000', 'left')

    // 中央信號
    let sign = ''
    let color = '#4a2000'
    if (phase === 'wait') {
      const dots = '．'.repeat(1 + (Math.floor(this.now * 2) % 3))
      sign = `預備${dots}別動`
    } else if (phase === 'draw') {
      sign = '拔槍！'
      color = '#d0001a'
    } else if (phase === 'result') sign = '這輪結果'
    else sign = '對決結束'
    const pulse = phase === 'draw' ? 1 + Math.max(0, 0.25 - sinceDraw) : 1
    draw.roundRect(g, 610, 100, 700, 150, 30, 'rgba(255,255,255,0.85)', '#7a3b10', 8)
    draw.text(g, sign, 960, 176, 96 * pulse, color)

    // 每位玩家一格
    const cells = draw.grid(this.ctx.players.length, 290, 1050, 60, 1860)
    this.ctx.players.forEach((p, i) => {
      const cell = cells[i]
      const s = this.logic.players.get(p.id)!
      draw.roundRect(g, cell.x + 10, cell.y + 10, cell.w - 20, cell.h - 20, 26, 'rgba(90,40,10,0.35)', p.hex, 6)
      const r = Math.min(70, cell.h * 0.2, cell.w * 0.16)
      const shot = this.shotAt.get(p.id)
      const recoil = shot !== undefined && this.now - shot < 0.25 ? (1 - (this.now - shot) / 0.25) * 16 : 0
      draw.avatar(g, p, cell.cx, cell.y + cell.h * 0.36 - recoil, r)
      draw.text(g, '🤠', cell.cx, cell.y + cell.h * 0.36 - r * 1.15 - recoil, r * 0.9)
      draw.text(g, p.name, cell.cx, cell.y + cell.h * 0.66, Math.min(34, cell.h * 0.09), '#fff')
      draw.text(g, `${s.points} 分`, cell.cx, cell.y + cell.h * 0.8, Math.min(40, cell.h * 0.1), '#ffe08a')
      // 個人狀態
      let tag = ''
      let tagColor = '#fff'
      if (s.falseStart) {
        tag = '偷跑！'
        tagColor = '#ff4d4d'
      } else if (s.reactMs !== null && phase !== 'wait') {
        tag = `🔫 ${s.reactMs} ms`
        tagColor = '#3ddc84'
      }
      if (phase === 'result') {
        const o = this.logic.lastResults[p.id]
        if (o?.kind === 'react') tag = `第${o.rank}名 +${o.points}（${o.ms}ms）`
        else if (o?.kind === 'miss') tag = '沒拔槍'
      }
      if (tag) draw.text(g, tag, cell.cx + r * 1.4, cell.y + cell.h * 0.22, Math.min(30, cell.h * 0.08), tagColor, 'left')
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 揮動是一次性的輸入，沒有連續狀態要清；斷線的人這輪就算沒反應
  }

  getResult() {
    if (!this.logic.isOver()) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '012-quick-draw',
  thumbnail: '🤠',
  instructions: [
    `共 ${ROUNDS} 輪對決，畫面出現「拔槍！」時把手機往上揮`,
    '信號出現前就揮動算偷跑，該輪 0 分（按鍵模式：信號前先按住也算偷跑）',
    '每輪最快 3 分、第二快 2 分、其他有拔槍的 1 分；總分最高獲勝（同分比總反應時間）',
  ],
  controller: { type: 'swing', swingDirection: 'up', safetyNotice: true },
  scoring: { unit: '分' },
  create: (ctx) => new QuickDraw(ctx),
})
