import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { FINISH, MashSprintLogic } from './logic'

class MashSprint implements MiniGame {
  private logic!: MashSprintLogic
  private c!: Canvas2D
  private now = 0
  private bump = new Map<string, number>() // 每人最近一次前進的時間，用來畫彈跳
  private lastSent = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new MashSprintLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.ctx.sendToPlayers({ prompt: '狂按！', locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    if (!this.logic.press(input.playerId, this.ctx.inputTime(input), this.now)) return
    this.bump.set(input.playerId, this.now)
    const r = this.logic.runners.get(input.playerId)!
    if (r.finishedAt !== null) {
      this.ctx.audio.success()
      this.ctx.sendToPlayers({ prompt: `🏁 抵達終點！${r.finishedAt.toFixed(2)} 秒`, locked: true }, [input.playerId])
      return
    }
    // 手機上的個人進度最多每 300ms 更新一次，避免訊息太多
    const last = this.lastSent.get(input.playerId) ?? -1
    if (this.now - last > 0.3) {
      this.lastSent.set(input.playerId, this.now)
      this.ctx.sendToPlayers({ score: `${r.steps} / ${FINISH} 步` }, [input.playerId])
    }
  }

  update(_dt: number, now: number) {
    this.now = now
    if (this.logic.isOver(now)) this.ctx.end()
    this.render()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#5ec8ff', '#2a8f4f')
    const remaining = this.ctx.duration - this.now
    draw.timerBar(g, remaining, this.ctx.duration)
    const lanes = draw.lanes(this.ctx.players.length, 100, 1060)
    const startX = 260
    const endX = 1760
    this.ctx.players.forEach((p, i) => {
      const lane = lanes[i]
      const r = this.logic.runners.get(p.id)!
      // 跑道
      draw.roundRect(g, startX - 40, lane.top + 6, endX - startX + 120, lane.h - 12, 18, i % 2 ? '#c96f3b' : '#d97f47')
      for (let x = startX; x < endX; x += 150) {
        g.fillStyle = 'rgba(255,255,255,0.15)'
        g.fillRect(x, lane.y - 2, 70, 4)
      }
      // 終點旗
      g.fillStyle = '#fff'
      g.fillRect(endX, lane.top + 8, 10, lane.h - 16)
      // 名字
      draw.text(g, p.name, 20, lane.y, Math.min(34, lane.h * 0.32), '#fff', 'left')
      // 角色
      const x = startX + (endX - startX) * Math.min(1, r.steps / FINISH)
      const since = this.now - (this.bump.get(p.id) ?? -9)
      const hop = since < 0.12 ? Math.sin((since / 0.12) * Math.PI) * lane.h * 0.18 : 0
      draw.avatar(g, p, x, lane.y - hop, Math.min(44, lane.h * 0.36))
      if (r.finishedAt !== null) draw.text(g, `🏁 ${r.finishedAt.toFixed(2)}s`, endX + 60, lane.y, 30, '#fff')
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 單鍵遊戲沒有連續狀態，斷線的人就停在原地
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '001-mash-sprint',
  thumbnail: '🏃',
  instructions: ['看到 GO 就狂按手機上的大按鈕', '每按一下角色往前跑一步', `跑完 ${FINISH} 步最快的人獲勝，時間到則比誰跑最遠`],
  controller: { type: 'single-button', label: '衝！' },
  scoring: { unit: '步' },
  create: (ctx) => new MashSprint(ctx),
})
