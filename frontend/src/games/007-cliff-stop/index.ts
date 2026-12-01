import { defineGame, draw, type Canvas2D, type ControllerState, type GameContext, type GameResult, type MiniGame, type PlayerInput, type RosterPlayer } from '@/sdk'
import { CLIFF, CliffStopLogic } from './logic'

const START_X = 250
const CLIFF_X = 1560
const PX_PER_M = (CLIFF_X - START_X) / CLIFF
const GRAVITY_PX = 2600 // 掉落動畫的重力（px/s²）
const SEND_GAP_MS = 320 // 同一人手機更新的最小間隔

class CliffStop implements MiniGame {
  private logic!: CliffStopLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  private startMs = 0
  private announced = new Set<string>() // 已播放停止／掉落音效並通知手機的人
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new CliffStopLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.started = true
    this.startMs = this.ctx.now()
    this.ctx.sendToPlayers({ prompt: '按住加速、放開煞車！只有一次機會', locked: false })
  }

  /** 同一人至少間隔 SEND_GAP_MS 才送一次；太密集就合併後延遲送出 */
  private send(id: string, state: ControllerState) {
    const nowMs = this.ctx.now()
    const last = this.lastSent.get(id) ?? -Infinity
    const queued = this.pending.get(id)
    if (queued) {
      Object.assign(queued, state)
      return
    }
    if (nowMs - last >= SEND_GAP_MS) {
      this.lastSent.set(id, nowMs)
      this.ctx.sendToPlayers(state, [id])
      return
    }
    this.pending.set(id, { ...state })
    this.ctx.setTimeout(() => {
      const s = this.pending.get(id)
      this.pending.delete(id)
      if (!s) return
      this.lastSent.set(id, this.ctx.now())
      this.ctx.sendToPlayers(s, [id])
    }, SEND_GAP_MS - (nowMs - last))
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.logic.isOver(this.ctx.now(), this.now)) return
    const at = Math.max(this.startMs, this.ctx.inputTime(input))
    if (input.inputType === 'press') {
      if (!this.logic.press(input.playerId, at)) return
      this.ctx.audio.beep(330, 0.12, 'sawtooth', 0.15)
      this.send(input.playerId, { prompt: '🚗 加速中…看準時機放開！' })
    } else if (input.inputType === 'release') {
      if (!this.logic.release(input.playerId, at)) return
      this.ctx.audio.whoosh()
      this.send(input.playerId, { prompt: '🛑 煞車中…', locked: true })
    }
  }

  update(_dt: number, now: number) {
    this.now = now
    const nowMs = this.ctx.now()
    for (const id of this.logic.tick(nowMs)) {
      this.send(id, { prompt: '😱 一直按著，衝下懸崖了！', locked: true })
    }
    this.checkSettled(nowMs)
    if (this.logic.isOver(nowMs, now)) {
      this.logic.finishAll(nowMs)
      this.ctx.end()
    }
    this.render(nowMs)
  }

  /** 車子停下或越過崖邊的瞬間：播音效、通知手機 */
  private checkSettled(nowMs: number) {
    this.ctx.players.forEach((p) => {
      if (this.announced.has(p.id)) return
      const v = this.logic.view(p.id, nowMs)
      if (v.phase === 'falling') {
        this.announced.add(p.id)
        this.ctx.audio.fail()
        this.send(p.id, { prompt: '💥 掉下去了！', score: '掉下去了', locked: true })
      } else if (v.phase === 'stopped') {
        this.announced.add(p.id)
        const gap = CLIFF - v.x
        if (gap < 5) this.ctx.audio.success()
        else this.ctx.audio.hit()
        this.send(p.id, { prompt: gap < 2 ? '😎 完美急停！' : '✅ 停住了', score: `離崖邊 ${gap.toFixed(2)} m`, locked: true })
      }
    })
  }

  private render(nowMs: number) {
    const { g } = this.c
    draw.clear(g, '#7fd3ff', '#d6f2ff')
    // 遠山
    g.fillStyle = '#a7d98b'
    g.beginPath()
    g.moveTo(0, 220)
    for (let x = 0; x <= 1920; x += 160) g.lineTo(x, 190 + Math.sin(x / 210) * 40)
    g.lineTo(1920, 1080)
    g.lineTo(0, 1080)
    g.fill()
    // 懸崖外：深谷與海
    const sea = g.createLinearGradient(0, 120, 0, 1080)
    sea.addColorStop(0, '#5a6b8c')
    sea.addColorStop(1, '#1b2a4a')
    g.fillStyle = sea
    g.fillRect(CLIFF_X, 110, 1920 - CLIFF_X, 970)

    const lanes = draw.lanes(this.ctx.players.length, 110, 1060)
    this.ctx.players.forEach((p, i) => this.renderLane(p, lanes[i], nowMs))

    // 頂部
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '按住加速、放開煞車，停在崖邊！', 30, 46, 34, '#123a5c', 'left')
    draw.text(g, '⚠️ 100 m 懸崖', 1890, 46, 34, '#b3261e', 'right')
  }

  private renderLane(p: RosterPlayer, lane: { y: number; h: number; top: number }, nowMs: number) {
    const { g } = this.c
    const carW = Math.min(150, lane.h * 0.95)
    const carH = carW * 0.42
    const groundY = lane.top + lane.h * 0.62
    const bottom = lane.top + lane.h

    // 地面（到崖邊為止）
    g.fillStyle = '#8a5a3b'
    g.fillRect(0, groundY, CLIFF_X, bottom - groundY)
    g.fillStyle = '#4caf50'
    g.fillRect(0, groundY, CLIFF_X, Math.max(4, lane.h * 0.05))
    // 崖面的岩石鋸齒
    g.fillStyle = '#6d4429'
    g.beginPath()
    g.moveTo(CLIFF_X, groundY)
    const steps = 5
    for (let k = 0; k <= steps; k++) {
      const yy = groundY + ((bottom - groundY) * k) / steps
      g.lineTo(CLIFF_X + (k % 2 ? -14 : 6), yy)
    }
    g.lineTo(CLIFF_X - 30, bottom)
    g.lineTo(CLIFF_X - 30, groundY)
    g.fill()
    // 刻度
    const fs = Math.max(14, Math.min(22, lane.h * 0.13))
    for (let m = 0; m <= CLIFF; m += 10) {
      const x = START_X + m * PX_PER_M
      g.fillStyle = m === CLIFF ? '#ff4d4d' : 'rgba(255,255,255,0.7)'
      g.fillRect(x - 2, groundY, 4, Math.min(16, (bottom - groundY) * 0.4))
      if (lane.h > 90) draw.text(g, `${m}`, x, groundY + (bottom - groundY) * 0.68, fs, 'rgba(255,255,255,0.85)')
    }
    // 起跑線
    g.fillStyle = '#fff'
    g.fillRect(START_X - 3, groundY - lane.h * 0.3, 6, lane.h * 0.3)
    // 崖邊警示旗
    g.fillStyle = '#333'
    g.fillRect(CLIFF_X - 4, groundY - lane.h * 0.42, 4, lane.h * 0.42)
    g.fillStyle = '#ff4d4d'
    g.beginPath()
    g.moveTo(CLIFF_X, groundY - lane.h * 0.42)
    g.lineTo(CLIFF_X - lane.h * 0.18, groundY - lane.h * 0.35)
    g.lineTo(CLIFF_X, groundY - lane.h * 0.28)
    g.fill()

    // 名字
    draw.text(g, p.name, 20, lane.top + lane.h * 0.22, Math.min(32, lane.h * 0.24), '#123a5c', 'left')
    g.fillStyle = p.hex
    g.fillRect(0, lane.top + 4, 8, lane.h - 8)

    const v = this.logic.view(p.id, nowMs)
    const carX = START_X + Math.min(v.x, CLIFF) * PX_PER_M

    // 煞車痕
    if (v.releaseX !== null) {
      const x0 = START_X + v.releaseX * PX_PER_M
      const x1 = Math.min(carX - carW * 0.15, CLIFF_X)
      if (x1 > x0) {
        g.fillStyle = 'rgba(30,20,15,0.7)'
        g.fillRect(x0, groundY - 3, x1 - x0, 6)
      }
    }

    if (v.phase === 'falling') {
      // 從崖邊水平飛出後下墜，裁切在本車道內並淡出
      const t = v.fallFor
      const fx = CLIFF_X + v.v * PX_PER_M * t
      const fy = groundY + 0.5 * GRAVITY_PX * t * t
      g.save()
      g.beginPath()
      g.rect(CLIFF_X - carW, lane.top, 1920 - CLIFF_X + carW, lane.h)
      g.clip()
      g.globalAlpha = Math.max(0, 1 - t / 1.4)
      this.drawCar(p, fx, fy, carW, carH, Math.min(1.2, t * 2.5), 0)
      g.restore()
      draw.text(g, '💥 掉下去了', CLIFF_X - 20, lane.top + lane.h * 0.22, Math.min(34, lane.h * 0.26), '#b3261e', 'right')
      return
    }

    const shake = v.phase === 'brake' ? Math.sin(nowMs / 25) * 1.5 : 0
    this.drawCar(p, carX, groundY + shake, carW, carH, v.phase === 'brake' ? 0.06 : v.phase === 'accel' ? -0.03 : 0, v.v)

    const labelY = lane.top + lane.h * 0.22
    const labelSize = Math.min(34, lane.h * 0.26)
    if (v.phase === 'stopped') {
      const gap = CLIFF - v.x
      draw.text(g, `離崖邊 ${gap.toFixed(2)} m`, Math.max(START_X + 260, carX - carW / 2), labelY, labelSize, gap < 2 ? '#d48800' : '#123a5c')
    } else if (v.phase === 'accel' || v.phase === 'brake') {
      draw.text(g, `${Math.round(v.v * 3.6)} km/h`, Math.max(START_X + 200, carX - carW / 2), labelY, labelSize * 0.85, v.phase === 'brake' ? '#b3261e' : '#123a5c')
    } else if (v.phase === 'idle') {
      draw.text(g, '等待出發…', START_X + 200, labelY, labelSize * 0.8, 'rgba(18,58,92,0.6)')
    }
  }

  /** 側面小車：(frontX, groundY) 是車頭底部 */
  private drawCar(p: RosterPlayer, frontX: number, groundY: number, w: number, h: number, tilt: number, speed: number) {
    const { g } = this.c
    const wheelR = h * 0.32
    g.save()
    g.translate(frontX - w / 2, groundY - wheelR)
    g.rotate(tilt)
    // 速度線
    if (speed > 8) {
      g.strokeStyle = 'rgba(255,255,255,0.8)'
      g.lineWidth = 3
      for (let k = 0; k < 3; k++) {
        const len = Math.min(120, speed * 3)
        const yy = -h * (0.2 + k * 0.25)
        g.beginPath()
        g.moveTo(-w / 2 - 10, yy)
        g.lineTo(-w / 2 - 10 - len, yy)
        g.stroke()
      }
    }
    // 車身
    draw.roundRect(g, -w / 2, -h * 0.75, w, h * 0.6, h * 0.18, p.hex, '#fff', 3)
    draw.roundRect(g, -w * 0.25, -h * 1.2, w * 0.45, h * 0.5, h * 0.18, p.hex, '#fff', 3)
    // 車窗與駕駛
    draw.roundRect(g, -w * 0.18, -h * 1.12, w * 0.32, h * 0.36, h * 0.1, '#e6f7ff')
    g.font = `${Math.round(h * 0.38)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(p.emoji, -w * 0.02, -h * 0.93)
    // 車燈
    g.fillStyle = '#ffe066'
    g.fillRect(w / 2 - 6, -h * 0.6, 6, h * 0.16)
    // 輪子
    for (const wx of [-w * 0.3, w * 0.3]) {
      g.beginPath()
      g.arc(wx, 0, wheelR, 0, Math.PI * 2)
      g.fillStyle = '#222'
      g.fill()
      g.beginPath()
      g.arc(wx, 0, wheelR * 0.45, 0, Math.PI * 2)
      g.fillStyle = '#bbb'
      g.fill()
    }
    g.restore()
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    // 斷線收不到 release：視為在斷線當下放開（輸入歸零），開始煞車
    if (this.logic.release(playerId, this.ctx.now())) this.ctx.audio.whoosh()
  }

  getResult(): GameResult | null {
    const nowMs = this.ctx.now()
    if (!this.logic.isOver(nowMs, this.now)) return null
    this.logic.finishAll(nowMs)
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '007-cliff-stop',
  thumbnail: '🚗',
  instructions: ['按住手機按鈕：小車開始加速', '放開：開始煞車滑行（每人只有一次）', `停得越靠近 ${CLIFF} m 外的崖邊越好，衝過頭就掉下去！`],
  controller: { type: 'hold-release', label: '按住加速' },
  scoring: { unit: 'm' },
  create: (ctx) => new CliffStop(ctx),
})
