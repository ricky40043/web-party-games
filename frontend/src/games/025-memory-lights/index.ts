import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { answerSeconds, COLORS, LIGHT_GAP, LIGHT_ON, MemoryLightsLogic, showSeconds, type Color } from './logic'

const INTRO = 0.8
const RESULT = 1.3
const PAD: Record<Color, { name: string; on: string; off: string; freq: number }> = {
  r: { name: '紅', on: '#ff6b6b', off: '#8a1f2b', freq: 330 },
  g: { name: '綠', on: '#69f0ae', off: '#1b6b3d', freq: 392 },
  b: { name: '藍', on: '#64b5ff', off: '#1d3f8a', freq: 523 },
  y: { name: '黃', on: '#ffe066', off: '#8a6d12', freq: 659 },
}

type Phase = 'wait' | 'intro' | 'show' | 'input' | 'result' | 'done'

class MemoryLights implements MiniGame {
  private logic!: MemoryLightsLogic
  private c!: Canvas2D
  private now = 0
  private phase: Phase = 'wait'
  private inputAtMs = 0
  private lit: { color: Color; until: number } | null = null
  private closeTimer: (() => void) | null = null
  private flashAt = new Map<string, { at: number; ok: boolean }>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new MemoryLightsLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.nextRound()
  }

  private setPhase(p: Phase) {
    this.phase = p
  }

  private nextRound() {
    const len = this.logic.length + 1
    // 剩下的時間連看完燈號再按都不夠，就直接結束（避免一輪做到一半被截斷）
    const need = INTRO + showSeconds(len) + len * 0.7 + 0.5
    if (this.logic.over || this.ctx.duration - this.ctx.gameTime() < need) return this.finish()
    this.logic.startRound()
    this.setPhase('intro')
    this.ctx.sendToPlayers({ prompt: `第 ${this.logic.round} 輪：看清楚燈號…`, locked: true }, [...this.logic.alive])
    this.ctx.after(INTRO, () => {
      if (this.phase !== 'intro') return
      this.setPhase('show')
      this.logic.seq.forEach((color, i) => {
        this.ctx.after(i * (LIGHT_ON + LIGHT_GAP), () => {
          if (this.phase !== 'show') return
          this.lit = { color, until: this.ctx.gameTime() + LIGHT_ON }
          this.ctx.audio.beep(PAD[color].freq, LIGHT_ON * 0.9, 'triangle', 0.12)
        })
      })
      this.ctx.after(showSeconds(this.logic.length), () => this.phase === 'show' && this.openInput())
    })
  }

  private openInput() {
    this.setPhase('input')
    this.lit = null
    this.logic.openInput()
    this.inputAtMs = this.ctx.now()
    this.ctx.audio.tick()
    this.ctx.sendToPlayers({ prompt: `換你！依序按出 ${this.logic.length} 個燈`, locked: false }, [...this.logic.alive])
    this.closeTimer = this.ctx.after(answerSeconds(this.logic.length), () => this.closeRound())
  }

  private closeRound() {
    if (this.phase !== 'input') return
    this.closeTimer?.()
    this.closeTimer = null
    const before = new Set([...this.logic.status].filter(([, s]) => s === 'playing').map(([id]) => id))
    this.logic.closeRound()
    if (before.size) this.ctx.sendToPlayers({ prompt: '時間到！出局，觀看中…', locked: true }, [...before])
    this.setPhase('result')
    this.ctx.after(RESULT, () => {
      if (this.phase === 'result') this.nextRound()
    })
  }

  private finish() {
    if (this.phase === 'done') return
    if (this.phase === 'input') this.logic.closeRound()
    this.phase = 'done'
    this.ctx.sendToPlayers({ prompt: '結束！看大螢幕', locked: true })
    this.ctx.end()
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press' || this.phase !== 'input') return
    const id = input.playerId
    const elapsed = (this.ctx.inputTime(input) - this.inputAtMs) / 1000
    const res = this.logic.press(id, String(input.inputData?.id), elapsed)
    if (res === 'ignored') return
    if (res === 'fail') {
      this.flashAt.set(id, { at: this.now, ok: false })
      this.ctx.audio.fail()
      const len = this.logic.bestLength.get(id) ?? 0
      this.ctx.sendToPlayers({ prompt: `按錯了！出局，觀看中…（紀錄 ${len} 個）`, locked: true }, [id])
    } else if (res === 'pass') {
      this.flashAt.set(id, { at: this.now, ok: true })
      this.ctx.audio.beep(880, 0.08, 'sine', 0.06)
      this.ctx.sendToPlayers(
        { prompt: `過關！${elapsed.toFixed(1)} 秒，等其他人…`, locked: true, score: `紀錄 ${this.logic.length} 個` },
        [id],
      )
    }
    if (this.logic.roundSettled()) this.closeRound()
  }

  update(_dt: number, now: number) {
    this.now = now
    if (now >= this.ctx.duration) this.finish()
    this.render()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#2b2d6e', '#120f33')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    const len = this.logic.length
    const title =
      this.phase === 'intro' || this.phase === 'show'
        ? `第 ${this.logic.round} 輪・記住 ${len} 個燈 👀`
        : this.phase === 'input'
          ? `換你們按！（${len} 個）`
          : this.phase === 'result'
            ? `第 ${this.logic.round} 輪結束・剩 ${this.logic.alive.size} 人`
            : this.phase === 'done'
              ? '結束！'
              : '記憶燈號'
    draw.text(g, title, 490, 130, 52, '#fff')

    // 2×2 燈
    const cx = 490
    const cy = 600
    const size = 330
    const gap = 30
    COLORS.forEach((color, i) => {
      const x = cx - size - gap / 2 + (i % 2) * (size + gap)
      const y = cy - size - gap / 2 + Math.floor(i / 2) * (size + gap)
      const on = this.lit?.color === color && this.now < this.lit.until
      if (on) {
        g.save()
        g.shadowColor = PAD[color].on
        g.shadowBlur = 80
        draw.roundRect(g, x, y, size, size, 50, PAD[color].on)
        g.restore()
      }
      draw.roundRect(g, x, y, size, size, 50, on ? PAD[color].on : PAD[color].off, on ? '#fff' : 'rgba(255,255,255,0.25)', on ? 10 : 4)
      draw.text(g, PAD[color].name, x + size / 2, y + size / 2, 80, on ? '#222' : 'rgba(255,255,255,0.5)')
    })
    if (this.phase === 'show') {
      // 示範進度點
      const shown = this.logic.seq.length
      for (let k = 0; k < shown; k++) {
        g.beginPath()
        g.arc(cx - (shown - 1) * 18 + k * 36, 990, 10, 0, Math.PI * 2)
        g.fillStyle = 'rgba(255,255,255,0.4)'
        g.fill()
      }
    }

    // 右側玩家列
    const lanes = draw.lanes(this.ctx.players.length, 110, 1060)
    const left = 1000
    const right = 1880
    this.ctx.players.forEach((p, i) => {
      const lane = lanes[i]
      const st = this.logic.status.get(p.id)
      const out = !this.logic.alive.has(p.id)
      const fl = this.flashAt.get(p.id)
      const flashing = fl && this.now - fl.at < 0.4
      const bg = flashing ? (fl.ok ? 'rgba(105,240,174,0.55)' : 'rgba(255,107,107,0.55)') : out ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.18)'
      draw.roundRect(g, left, lane.top + 5, right - left, lane.h - 10, 20, bg, p.hex, 4)
      const r = Math.min(36, lane.h * 0.32)
      g.save()
      if (out) g.globalAlpha = 0.45
      draw.avatar(g, p, left + r + 16, lane.y, r)
      g.restore()
      const fs = Math.min(32, lane.h * 0.3)
      draw.text(g, p.name, left + r * 2 + 30, lane.y - (lane.h > 90 ? fs * 0.6 : 0), fs, out ? '#999' : '#fff', 'left')
      // 進度點（只在作答時顯示自己按到第幾個，不洩漏顏色）
      if (lane.h > 90 && (this.phase === 'input' || this.phase === 'result') && st) {
        const prog = this.logic.progress.get(p.id) ?? 0
        const dot = Math.min(14, (right - left - 360) / Math.max(1, len) / 2.6)
        for (let k = 0; k < len; k++) {
          g.beginPath()
          g.arc(left + r * 2 + 30 + dot + k * dot * 2.6, lane.y + fs * 0.7, dot, 0, Math.PI * 2)
          g.fillStyle = k < prog ? '#69f0ae' : 'rgba(255,255,255,0.25)'
          g.fill()
        }
      }
      const icon = out ? '❌' : st === 'passed' ? '✅' : this.phase === 'input' ? '🤔' : '🙂'
      draw.text(g, icon, right - 170, lane.y, Math.min(40, lane.h * 0.36))
      const bestLen = this.logic.bestLength.get(p.id) ?? 0
      draw.text(g, `${bestLen} 個`, right - 24, lane.y, Math.min(34, lane.h * 0.3), '#ffe066', 'right')
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 離散按鍵，沒有連續狀態；斷線的人時間到沒按完就出局
  }

  getResult() {
    if (this.phase !== 'done') return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '025-memory-lights',
  thumbnail: '🚦',
  instructions: [
    '大螢幕的 4 顆燈會依序亮起，記住順序！',
    '輪到你時在手機上照順序按出來，從 3 個開始，每輪多 1 個',
    '按錯一顆就出局（保留紀錄）；記得越長越高分，同長度按得越快越前面',
  ],
  controller: {
    type: 'multi-button',
    columns: 2,
    buttons: [
      { id: 'r', label: '紅', color: '#ff4d6d' },
      { id: 'g', label: '綠', color: '#2ec27e' },
      { id: 'b', label: '藍', color: '#3a86ff' },
      { id: 'y', label: '黃', color: '#f5b700' },
    ],
  },
  scoring: { unit: '個' },
  create: (ctx) => new MemoryLights(ctx),
})
