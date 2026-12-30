import { tableCells } from './layout'
import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import {
  BALL_R,
  BUMPER_POINTS,
  FLIP_THICK,
  flipperTip,
  LIVES,
  PinballLogic,
  SWING_SEC,
  TARGET_BONUS,
  TH,
  TW,
  WALLS,
  type Table,
} from './logic'
import { PinballScene } from './scene3d'

interface Pop {
  id: string
  x: number
  y: number
  text: string
  color: string
  at: number
}

const BUMPER_COLORS = ['#ff5ca8', '#4cc9f0', '#ffc12e']

class PinballArcade implements MiniGame {
  private logic!: PinballLogic
  private c!: Canvas2D
  private scene?: PinballScene
  private now = 0
  private started = false
  private ended = false
  private pops: Pop[] = []
  private dirty = new Set<string>()
  private lastSent = new Map<string, number>()
  private bonusFlash = new Map<string, number>()
  private bumperFlash = new Map<string, number[]>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new PinballLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
      this.ctx.options?.lives ?? LIVES,
    )
    this.ctx.players.forEach((p) => this.bumperFlash.set(p.id, [-9, -9, -9]))
    this.scene=new PinballScene(this.ctx)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents='none'
    if(this.scene.engine.renderer)this.scene.update(0,this.logic,this.bumperFlash,this.bonusFlash)
    this.render()
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({ prompt: '按一下擋板揮動！別讓彈珠掉下去', locked: false, score: `0 分 ・ ${'⚪'.repeat(this.logic.lives)}` })
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.ended || input.inputType !== 'press') return
    const side = String(input.inputData?.id ?? '')
    const lag = Math.min(0.2, Math.max(0, (this.ctx.now() - this.ctx.inputTime(input)) / 1000))
    if (this.logic.flip(input.playerId, side, lag)) this.ctx.audio.beep(side === 'L' ? 300 : 340, 0.04, 'square', 0.08)
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started && !this.ended) {
      const evs = this.logic.step(dt)
      evs.forEach((ev, id) => {
        const t = this.logic.tables.get(id)!
        if (ev.bumpers.length) {
          this.ctx.audio.beep(760 + ev.bumpers[0] * 120, 0.05, 'triangle', 0.1)
          const fl = this.bumperFlash.get(id)!
          ev.bumpers.forEach((i) => {
            fl[i] = now
            const b = t.bumpers[i]
            this.pops.push({ id, x: b.x, y: b.y - b.r - 10, text: `+${BUMPER_POINTS}`, color: '#fff', at: now })
          })
          this.dirty.add(id)
        }
        if (ev.targetsLit.length) this.ctx.audio.beep(1200, 0.05, 'sine', 0.08)
        if (ev.bonus) {
          this.ctx.audio.success()
          this.bonusFlash.set(id, now)
          this.pops.push({ id, x: TW / 2, y: 520, text: `全亮！+${TARGET_BONUS}`, color: '#ffc12e', at: now })
          this.dirty.add(id)
        }
        if (ev.drained) {
          this.ctx.audio.fail()
          this.dirty.add(id)
          if (ev.out) this.ctx.sendToPlayers({ prompt: `彈珠用完了！最後 ${t.score} 分`, locked: true }, [id])
        }
      })
      // 手機上的分數與剩餘彈珠（同一人 ≥300ms）
      for (const id of this.dirty) {
        if (now - (this.lastSent.get(id) ?? -1) < 0.3) continue
        this.dirty.delete(id)
        this.lastSent.set(id, now)
        const t = this.logic.tables.get(id)!
        this.ctx.sendToPlayers({ score: `${t.score} 分 ・ ${'⚪'.repeat(Math.max(0, t.lives))}` }, [id])
      }
      if (this.logic.isOver(now)) {
        this.ended = true
        this.ctx.sendToPlayers({ prompt: '時間到！看大螢幕', locked: true })
        this.ctx.end()
      }
    }
    this.pops = this.pops.filter((p) => now - p.at < 0.9)
    if(this.scene?.engine.renderer)this.scene.update(now,this.logic,this.bumperFlash,this.bonusFlash)
    this.render()
  }

  // ---------------- 繪圖 ----------------

  private render() {
    const { g } = this.c
    if(this.scene?.engine.renderer)g.clearRect(0,0,this.c.width,this.c.height)
    else draw.clear(g, '#1d1b4f', '#0c0a2a')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '🎯 彈珠台', 40, 47, 40, '#fff', 'left', 900)
    const cells = tableCells(this.ctx.players.length)
    this.ctx.players.forEach((p, i) => this.drawTable(g, p.id, cells[i]))
  }

  private drawTable(g: CanvasRenderingContext2D, id: string, cell: { x: number; y: number; w: number; h: number; cx: number }) {
    const p = this.ctx.player(id)!
    const t = this.logic.tables.get(id)!
    const head = 46
    const scale = Math.min((cell.w - 20) / TW, (cell.h - head - 14) / TH)
    const w = TW * scale
    const h = TH * scale
    const ox = cell.cx - w / 2
    const oy = cell.y + head + 4

    // 名牌：頭像、名字、分數、剩餘彈珠
    const hy = cell.y + head / 2 + 2
    const nameX = cell.cx - Math.max(w / 2, 150)
    if(!this.scene?.engine.renderer) draw.avatar(g, p, nameX + 20, hy, 20)
    // 右緣用到整格寬，名字、分數、彈珠各有位置；底色讓飄落的紙片不影響閱讀
    const right = cell.cx + Math.max(w / 2, Math.min(cell.w / 2 - 12, 215))
    const textX = nameX + (this.ctx.players.length <= 4 ? 72 : 48)
    draw.roundRect(g, textX - 10, hy - 20, right - textX + 20, 40, 20, 'rgba(10, 8, 34, 0.7)')
    draw.text(g, '●'.repeat(Math.max(0, t.lives)) + '○'.repeat(this.logic.lives - Math.max(0, t.lives)), right, hy, 20, '#fff', 'right')
    draw.text(g, `${t.score}`, right - 70, hy, 30, '#ffc12e', 'right', 900)
    draw.text(g, p.name, textX, hy, 24, '#fff', 'left', 800, right - 70 - textX - Math.max(50, draw.canvasMeasure(g, 900)(`${t.score}`, 30)) - 10)

    g.save()
    g.translate(ox, oy)
    g.scale(scale, scale)

    const active3d=!!this.scene?.engine.renderer
    if(!active3d){
    // 桌面
    const flash = this.now - (this.bonusFlash.get(id) ?? -9) < 0.6
    g.beginPath()
    g.moveTo(0, 110)
    g.lineTo(110, 0)
    g.lineTo(390, 0)
    g.lineTo(500, 110)
    g.lineTo(500, TH)
    g.lineTo(0, TH)
    g.closePath()
    const grad = g.createLinearGradient(0, 0, 0, TH)
    grad.addColorStop(0, flash ? '#6a4cff' : '#2e2a8a')
    grad.addColorStop(1, flash ? '#ff5ca8' : '#151248')
    g.fillStyle = grad
    g.fill()
    g.lineWidth = 8
    g.strokeStyle = p.hex
    g.stroke()

    // 星星裝飾
    g.fillStyle = 'rgba(255,255,255,0.18)'
    for (let k = 0; k < 14; k++) {
      g.beginPath()
      g.arc((k * 137) % TW, 40 + ((k * 89) % 520), 2.5, 0, Math.PI * 2)
      g.fill()
    }

    // 導軌
    g.lineCap = 'round'
    g.strokeStyle = '#c9c6ff'
    g.lineWidth = 8
    for (const s of WALLS.slice(2)) {
      g.beginPath()
      g.moveTo(s.ax, s.ay)
      g.lineTo(s.bx, s.by)
      g.stroke()
    }

    }
    // 保險桿
    const fl = this.bumperFlash.get(id)!
    t.bumpers.forEach((b, i) => {
      const hit = this.now - fl[i] < 0.15
      if(!active3d){
      g.beginPath()
      g.arc(b.x, b.y, b.r * (hit ? 1.12 : 1), 0, Math.PI * 2)
      g.fillStyle = hit ? '#fff' : BUMPER_COLORS[i % BUMPER_COLORS.length]
      g.fill()
      g.lineWidth = 6
      g.strokeStyle = '#fff'
      g.stroke()
      }
      draw.text(g, `${BUMPER_POINTS}`, b.x, b.y + 2, 26, hit ? '#2a1d5c' : '#fff')
    })

    // 目標燈
    if(!active3d)t.targets.forEach((tg) => {
      g.beginPath()
      g.arc(tg.x, tg.y, tg.r, 0, Math.PI * 2)
      g.fillStyle = tg.lit ? '#ffe066' : '#4a4780'
      g.fill()
      if (tg.lit) {
        g.lineWidth = 4
        g.strokeStyle = '#fff'
        g.stroke()
      }
    })
    const lit = t.targets.filter((x) => x.lit).length
    draw.text(g, `目標燈 ${lit}/${t.targets.length}`, TW / 2, 560, 26, 'rgba(255,255,255,0.75)')

    // 擋板
    for (const f of active3d?[]:[t.flippers.L, t.flippers.R]) {
      const tip = flipperTip(f)
      g.strokeStyle = '#ffffff'
      g.lineWidth = FLIP_THICK * 2 + 4
      g.beginPath()
      g.moveTo(f.px, f.py)
      g.lineTo(tip.x, tip.y)
      g.stroke()
      g.strokeStyle = p.hex
      g.lineWidth = FLIP_THICK * 2 - 4
      g.stroke()
      g.beginPath()
      g.arc(f.px, f.py, 7, 0, Math.PI * 2)
      g.fillStyle = '#fff'
      g.fill()
    }

    // 彈珠
    if (t.ball&&!active3d) {
      g.beginPath()
      g.arc(t.ball.x, t.ball.y, BALL_R, 0, Math.PI * 2)
      const bg = g.createRadialGradient(t.ball.x - 4, t.ball.y - 4, 2, t.ball.x, t.ball.y, BALL_R)
      bg.addColorStop(0, '#ffffff')
      bg.addColorStop(1, '#9aa5b8')
      g.fillStyle = bg
      g.fill()
    } else if (!t.ball&&!t.out && this.started) {
      draw.text(g, '準備發球…', TW / 2, 120, 34, '#fff')
    }

    // 分數彈跳字
    this.pops
      .filter((q) => q.id === id)
      .forEach((q) => {
        const k = (this.now - q.at) / 0.9
        g.globalAlpha = 1 - k
        draw.text(g, q.text, q.x, q.y - k * 40, q.text.length > 4 ? 44 : 30, q.color, 'center', 900)
        g.globalAlpha = 1
      })

    if (t.out) {
      g.fillStyle = 'rgba(0,0,0,0.55)'
      g.fillRect(0, 0, TW, TH)
      draw.text(g, '彈珠用完了', TW / 2, TH / 2 - 30, 54, '#fff', 'center', 900)
      draw.text(g, `${t.score} 分`, TW / 2, TH / 2 + 40, 60, '#ffc12e', 'center', 900)
    }
    g.restore()
    void h
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 擋板只靠單次按鍵觸發，0.25 秒後自己放下，沒有要歸零的連續狀態；斷線的台子彈珠會自然掉落
  }

  getResult() {
    if (!this.ended && !this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy(){this.scene?.dispose()}
}

/** 讓型別檢查知道 Table 有被用到（繪圖用） */
export type { Table }

export default defineGame({
  gameId: '111-pinball-arcade',
  thumbnail: '🎯',
  instructions: [
    `每人一台彈珠台！按手機的「左」「右」讓擋板揮動 ${SWING_SEC} 秒，把彈珠打回去`,
    `擊中保險桿 +${BUMPER_POINTS}，四顆目標燈全部點亮 +${TARGET_BONUS}`,
    `彈珠掉出底部扣一顆（共 ${LIVES} 顆），時間到或彈珠用完結束，分數最高者獲勝`,
  ],
  controller: {
    type: 'multi-button',
    buttons: [
      { id: 'L', label: '⬅ 左擋板', color: '#3a86ff' },
      { id: 'R', label: '右擋板 ➡', color: '#ff4d6d' },
    ],
    columns: 2,
  },
  scoring: { unit: '分' },
  create: (ctx) => new PinballArcade(ctx),
})
