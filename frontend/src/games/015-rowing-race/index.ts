import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { FINISH, RowingLogic, TARGET_MAX, TARGET_MIN, type RhythmTag } from './logic'

const TAG_TEXT: Record<RhythmTag, string> = {
  first: '出發！',
  fast: '太快了，放慢一點',
  good: '節奏剛好！',
  slow: '太慢了，再快一點',
}

class RowingRace implements MiniGame {
  private logic!: RowingLogic
  private c!: Canvas2D
  private now = 0
  private strokeAt = new Map<string, number>()
  private lastSent = new Map<string, number>()
  private finishedSent = new Set<string>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new RowingLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.ctx.sendToPlayers({ prompt: `大約每 ${TARGET_MIN}～${TARGET_MAX} 秒揮一下划槳！`, score: '0 m', locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'swing') return
    const power = Number(input.inputData?.power)
    if (!this.logic.stroke(input.playerId, this.ctx.inputTime(input), power, this.now)) return
    this.strokeAt.set(input.playerId, this.now)
    const b = this.logic.boats.get(input.playerId)!
    if (b.lastTag === 'good') this.ctx.audio.beep(660, 0.08, 'triangle', 0.35)
    else this.ctx.audio.tick()
    const last = this.lastSent.get(input.playerId) ?? -1
    if (this.now - last >= 0.3) {
      this.lastSent.set(input.playerId, this.now)
      this.ctx.sendToPlayers({ prompt: TAG_TEXT[b.lastTag], score: `${b.x.toFixed(0)} / ${FINISH} m` }, [input.playerId])
    }
  }

  update(dt: number, now: number) {
    this.now = now
    this.logic.step(dt, now)
    this.logic.boats.forEach((b, id) => {
      if (b.finishedAt !== null && !this.finishedSent.has(id)) {
        this.finishedSent.add(id)
        this.ctx.audio.success()
        this.ctx.sendToPlayers({ prompt: `🏁 抵達終點！${b.finishedAt.toFixed(2)} 秒`, locked: true }, [id])
      }
    })
    if (this.logic.isOver(now)) this.ctx.end()
    this.render()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#8fe3ff', '#1f8ac0')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '🚣 划船競速', 40, 46, 38, '#06415e', 'left')
    draw.text(g, `目標節奏 ${TARGET_MIN}～${TARGET_MAX} 秒一槳`, 1880, 46, 28, '#06415e', 'right')

    const lanes = draw.lanes(this.ctx.players.length, 100, 1060)
    const startX = 300
    const endX = 1760
    const toX = (m: number) => startX + ((endX - startX) * m) / FINISH
    this.ctx.players.forEach((p, i) => {
      const lane = lanes[i]
      const b = this.logic.boats.get(p.id)!
      // 水道
      draw.roundRect(g, 20, lane.top + 4, 1880, lane.h - 8, 16, i % 2 ? '#2aa6db' : '#33b4e8')
      // 浪花（隨距離捲動，看得出速度）
      g.strokeStyle = 'rgba(255,255,255,0.35)'
      g.lineWidth = 3
      for (let k = 0; k < 14; k++) {
        const wx = startX - 200 + (((k * 140 - b.x * 12 + this.now * 20) % 1960) + 1960) % 1960
        const wy = lane.top + lane.h * (0.25 + ((k * 37) % 50) / 100)
        g.beginPath()
        g.arc(wx, wy, 10, Math.PI * 1.1, Math.PI * 1.9)
        g.stroke()
      }
      // 距離標記與終點
      for (let m = 50; m < FINISH; m += 50) {
        g.fillStyle = 'rgba(255,255,255,0.35)'
        g.fillRect(toX(m) - 2, lane.top + 8, 4, lane.h - 16)
      }
      g.fillStyle = '#fff'
      g.fillRect(toX(FINISH), lane.top + 6, 12, lane.h - 12)
      g.fillStyle = '#e03131'
      for (let y = lane.top + 6; y < lane.top + lane.h - 6; y += 24) g.fillRect(toX(FINISH), y, 12, 12)
      // 名字
      draw.text(g, p.name, 40, lane.y, Math.min(32, lane.h * 0.3), '#fff', 'left')

      // 船
      const x = toX(b.x)
      const s = Math.min(1, lane.h / 120)
      const since = this.now - (this.strokeAt.get(p.id) ?? -9)
      const oar = since < 0.4 ? Math.sin((since / 0.4) * Math.PI) : 0
      g.save()
      g.translate(x, lane.y)
      g.scale(s, s)
      // 槳
      g.strokeStyle = '#7a4a1c'
      g.lineWidth = 7
      for (const dir of [-1, 1]) {
        g.beginPath()
        g.moveTo(0, 0)
        g.lineTo(-30 + oar * 60, dir * 52)
        g.stroke()
      }
      // 船身
      g.beginPath()
      g.moveTo(-70, -16)
      g.lineTo(60, -16)
      g.quadraticCurveTo(95, 0, 60, 16)
      g.lineTo(-70, 16)
      g.closePath()
      g.fillStyle = p.hex
      g.fill()
      g.lineWidth = 4
      g.strokeStyle = '#fff'
      g.stroke()
      g.restore()
      draw.avatar(g, p, x - 6 * s, lane.y - 4 * s, Math.min(30, lane.h * 0.24))
      // 速度與距離
      const info = b.finishedAt !== null ? `🏁 ${b.finishedAt.toFixed(2)}s` : `${b.x.toFixed(0)} m`
      draw.text(g, info, Math.min(x + 110 * s, 1880), lane.y - lane.h * 0.28, Math.min(26, lane.h * 0.22), '#fff', 'left')
      if (since < 0.8 && b.finishedAt === null) {
        const col = b.lastTag === 'good' ? '#b2f2bb' : b.lastTag === 'first' ? '#fff' : '#ffc9c9'
        draw.text(g, b.lastTag === 'good' ? '👍' : b.lastTag === 'fast' ? '太快' : b.lastTag === 'slow' ? '太慢' : '', x, lane.y + lane.h * 0.32, Math.min(24, lane.h * 0.2), col)
      }
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 揮動是一次性的輸入；斷線的人船靠慣性慢慢停下
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '015-rowing-race',
  thumbnail: '🚣',
  instructions: [
    '每揮一下手機就划一槳，力道越大推得越遠',
    `節奏最重要：大約每 ${TARGET_MIN}～${TARGET_MAX} 秒一槳最快，亂划反而慢`,
    `先划完 ${FINISH} 公尺的人獲勝，時間到則比距離`,
  ],
  controller: { type: 'swing', swingDirection: 'any', safetyNotice: true },
  scoring: { unit: 'm' },
  create: (ctx) => new RowingRace(ctx),
})
