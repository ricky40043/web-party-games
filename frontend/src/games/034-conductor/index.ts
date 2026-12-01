import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { bpmAt, COMBO_BONUS_AT, ConductorLogic, type Grade } from './logic'

const INSTRUMENTS = ['🎻', '🎺', '🥁', '🎷', '🎹', '🎸', '🪗', '🪕']
const GRADE_TEXT: Record<Grade, string> = { perfect: '完美！', good: '好！', ok: '普通', miss: '亂揮…' }
const GRADE_COLOR: Record<Grade, string> = { perfect: '#ffd43b', good: '#69db7c', ok: '#74c0fc', miss: '#ff8787' }

class Conductor implements MiniGame {
  private logic!: ConductorLogic
  private c!: Canvas2D
  private now = 0
  private nextBeat = 0 // 下一個要播放節拍音的拍點
  private lastBeatAt = -9 // 最近一拍的遊戲時間（畫光圈）
  private lastBeatIdx = -1
  private lastSent = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new ConductorLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.ctx.sendToPlayers({ prompt: '跟著大螢幕的光圈，在拍點揮動！', locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'swing') return
    // 換算成遊戲時間：現在的遊戲時間減掉「輸入發生到現在」經過的時間，抵消網路延遲
    const ago = Math.max(0, (this.ctx.now() - this.ctx.inputTime(input)) / 1000)
    const hit = this.logic.swing(input.playerId, this.now - ago, this.now)
    if (!hit) return
    if (hit.grade === 'perfect') this.ctx.audio.beep(1320, 0.06, 'triangle', 0.05)
    const last = this.lastSent.get(input.playerId) ?? -1
    if (this.now - last >= 0.3) {
      this.lastSent.set(input.playerId, this.now)
      const m = this.logic.musicians.get(input.playerId)!
      const combo = hit.combo >= 2 ? `　連擊 ${hit.combo}` : ''
      this.ctx.sendToPlayers({ prompt: `${GRADE_TEXT[hit.grade]}${hit.points ? ` +${hit.points}` : ''}${combo}（共 ${m.score} 分）` }, [input.playerId])
    }
  }

  update(_dt: number, now: number) {
    this.now = now
    const beats = this.logic.beats
    // 節拍器：每拍一聲，每 4 拍的第一拍重音
    while (this.nextBeat < beats.length && beats[this.nextBeat] <= now) {
      const accent = this.nextBeat % 4 === 0
      if (now - beats[this.nextBeat] < 0.1) this.ctx.audio.beep(accent ? 1320 : 880, 0.07, 'sine', accent ? 0.12 : 0.08)
      this.lastBeatAt = beats[this.nextBeat]
      this.lastBeatIdx = this.nextBeat
      this.nextBeat++
    }
    this.logic.resolve(now)
    if (this.logic.isOver(now)) this.ctx.end()
    this.render()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#2b1b6b', '#0f2a5c')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    this.drawPodium()
    const cells = draw.grid(this.ctx.players.length, 470, 1060)
    this.ctx.players.forEach((p, i) => this.drawMusician(cells[i], p, i))
  }

  /** 舞台中央的指揮光圈：預告圈往內縮，到拍點時跟中心圈重疊並亮起 */
  private drawPodium() {
    const { g } = this.c
    const cx = 960
    const cy = 270
    const R = 120
    const since = this.now - this.lastBeatAt
    const flash = since >= 0 && since < 0.25 ? 1 - since / 0.25 : 0
    // 光暈
    if (flash > 0) {
      g.beginPath()
      g.arc(cx, cy, R + 60 * (1 - flash) + 10, 0, Math.PI * 2)
      g.fillStyle = `rgba(255,212,59,${0.35 * flash})`
      g.fill()
    }
    g.beginPath()
    g.arc(cx, cy, R, 0, Math.PI * 2)
    g.fillStyle = flash > 0 ? `rgba(255,236,153,${0.5 + 0.5 * flash})` : 'rgba(255,255,255,0.12)'
    g.fill()
    g.lineWidth = 8
    g.strokeStyle = '#ffd43b'
    g.stroke()
    // 預告圈
    const next = this.logic.beats[this.nextBeat]
    if (next !== undefined) {
      const until = next - this.now
      if (until < 0.9) {
        g.beginPath()
        g.arc(cx, cy, R * (1 + until * 1.6), 0, Math.PI * 2)
        g.lineWidth = 6
        g.strokeStyle = `rgba(255,255,255,${0.9 - until * 0.6})`
        g.stroke()
      }
    }
    // 指揮棒：依拍子左右擺動
    const beatPhase = this.lastBeatIdx >= 0 ? Math.min(1, since / 0.4) : 0
    const side = this.lastBeatIdx % 2 === 0 ? 1 : -1
    const ang = -Math.PI / 2 + side * (0.6 - 0.6 * beatPhase)
    g.save()
    g.translate(cx, cy + 30)
    g.rotate(ang + Math.PI / 2)
    g.fillStyle = '#fff'
    g.fillRect(-4, -R * 0.95, 8, R * 0.95)
    g.fillStyle = '#c0843b'
    g.fillRect(-7, -R * 0.25, 14, R * 0.25)
    g.restore()
    const count = this.lastBeatIdx >= 0 ? (this.lastBeatIdx % 4) + 1 : 0
    draw.text(g, count ? `${count}` : '準備', cx, cy - 10, 72, '#2b1b6b')
    draw.text(g, `♩ = ${Math.round(bpmAt(this.now, this.ctx.duration))}`, cx + 300, cy, 40, '#fff')
    draw.text(g, '🎼 光圈收縮到中心時揮動！', cx - 380, cy, 34, '#fff')
    draw.text(g, `連擊 ${COMBO_BONUS_AT} 以上每拍多 +1`, cx, cy + R + 40, 28, 'rgba(255,255,255,0.8)')
  }

  private drawMusician(cell: ReturnType<typeof draw.grid>[number], p: GameContext['players'][number], i: number) {
    const { g } = this.c
    const m = this.logic.musicians.get(p.id)!
    const sinceHit = this.now - m.lastAt
    const bounce = m.last && m.last.grade !== 'miss' && sinceHit < 0.2 ? Math.sin((sinceHit / 0.2) * Math.PI) * 10 : 0
    draw.roundRect(g, cell.x + 10, cell.y + 10, cell.w - 20, cell.h - 20, 26, 'rgba(255,255,255,0.12)', p.hex, 6)
    const r = Math.min(44, cell.h * 0.16)
    const ax = cell.x + 30 + r
    const ay = cell.y + cell.h / 2 - bounce
    draw.avatar(g, p, ax, ay, r)
    draw.text(g, INSTRUMENTS[i % INSTRUMENTS.length], ax + r * 0.9, ay + r * 0.8, r * 0.9)
    const tx = ax + r + 24
    const fs = Math.min(32, cell.h * 0.13)
    draw.text(g, p.name, tx, cell.y + cell.h * 0.27, fs, '#fff', 'left')
    draw.text(g, `${m.score} 分`, tx, cell.y + cell.h * 0.5, fs * 1.15, '#ffd43b', 'left')
    const hot = m.combo >= COMBO_BONUS_AT
    draw.text(g, `連擊 ${m.combo}${hot ? ' 🔥' : ''}`, tx, cell.y + cell.h * 0.73, fs * 0.9, hot ? '#ff922b' : 'rgba(255,255,255,0.8)', 'left')
    if (m.last && sinceHit < 0.6) {
      const alpha = 1 - sinceHit / 0.6
      g.globalAlpha = alpha
      draw.text(g, GRADE_TEXT[m.last.grade], cell.x + cell.w - 30, cell.y + cell.h * 0.35 - sinceHit * 40, fs * 1.1, GRADE_COLOR[m.last.grade], 'right')
      g.globalAlpha = 1
    }
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 揮動是離散輸入；斷線的人之後的拍會被算成漏拍
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '034-conductor',
  thumbnail: '🎼',
  instructions: [
    '聽節拍器、看大螢幕的光圈，在拍點揮動手機（或點一下按鈕）',
    '越準分數越高：完美 3 分、好 2 分、普通 1 分，同一拍只算一次',
    `節奏會越來越快；亂揮或漏拍會中斷連擊，連擊 ${COMBO_BONUS_AT} 以上每拍多 1 分`,
  ],
  controller: { type: 'swing', swingDirection: 'any', safetyNotice: true },
  scoring: { unit: '分' },
  create: (ctx) => new Conductor(ctx),
})
