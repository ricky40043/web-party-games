import { defineGame, draw, teams, type Canvas2D, type ControllerButton, type ControllerState, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { KINDS, makeOrders, orderText, ProducePickLogic, ROT_PENALTY, type Garden } from './logic'
import { ProduceScene } from './scene3d'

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

interface Fx {
  at: number
  teamId: string
  kind: number
  rot: boolean
}

class ProducePick implements MiniGame {
  private logic!: ProducePickLogic
  private c!: Canvas2D
  private scene?: ProduceScene
  private now = 0
  private phone!: PhoneSender
  private fx: Fx[] = []
  private ended = false

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new ProducePickLogic(
      this.ctx.players.map((p) => p.id),
      makeOrders(this.ctx.random),
      this.ctx.duration,
      this.ctx.random,
    undefined, this.ctx.options?.rotPenalty,
    )
    this.scene = new ProduceScene(this.ctx, this.logic)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents = 'none'
    this.phone = new PhoneSender(this.ctx)
  }

  start() {
    this.ctx.players.forEach((p) => this.sendPlayer(p.id))
  }

  private sendPlayer(id: string) {
    const g = this.logic.gardenOf.get(id)
    const roles = this.logic.roles.get(id) ?? []
    if (!g) return
    const buttons: ControllerButton[] = roles.map((k) => ({ id: String(k), label: `${KINDS[k].emoji} 採${KINDS[k].name}`, color: KINDS[k].color }))
    const need = this.logic.need(g)
    const left = need.map((n, i) => n - g.basket[i])
    const mine = roles.map((k) => `${KINDS[k].emoji}還差 ${left[k]}`).join('、')
    this.phone.send(id, {
      prompt: `訂單：${orderText(need)}｜你負責 ${mine}`,
      buttons,
      columns: 1,
      locked: false,
      score: `${g.team.name} 出貨 ${g.shipped}｜我採 ${this.logic.used.get(id) ?? 0}・爛 ${this.logic.rotted.get(id) ?? 0}`,
    })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press' || this.ended) return
    const kind = Number(input.inputData?.id)
    const res = this.logic.pick(input.playerId, kind, this.ctx.inputTime(input), this.now)
    if (res === 'ignored') return
    const g = this.logic.gardenOf.get(input.playerId)!
    this.fx.push({ at: this.now, teamId: g.team.id, kind, rot: res === 'rot' })
    if (this.fx.length > 60) this.fx.shift()
    if (res === 'rot') this.ctx.audio.fail()
    else if (res === 'ship') this.ctx.audio.success()
    else this.ctx.audio.beep(520 + kind * 140, 0.06, 'triangle', 0.15)
    // 籃子變了，整隊的「還差幾個」都要更新（有節流）
    g.team.members.forEach((m) => this.sendPlayer(m))
  }

  update(dt: number, now: number) {
    this.now = now
    if (!this.ended && this.logic.isOver(now)) {
      this.ended = true
      this.ctx.sendToPlayers({ prompt: '收工！', locked: true })
      this.ctx.end()
    }
    if(this.scene?.engine.renderer)this.scene.update(dt,now,this.logic,this.fx)
    this.render()
  }

  // ---------- 繪圖 ----------

  private render() {
    const { g } = this.c
    const active3d=!!this.scene?.engine.renderer
    if(active3d)g.clearRect(0,0,this.c.width,this.c.height)
    else draw.clear(g, '#9be7ff', '#bdf5a0')
    // 太陽與雲
    if (!active3d) {
    g.beginPath()
    g.arc(1800, 140, 70, 0, Math.PI * 2)
    g.fillStyle = '#ffe066'
    g.fill()
    for (let i = 0; i < 4; i++) {
      const x = ((i * 520 + this.now * 25) % 2300) - 200
      draw.text(g, '☁️', x, 110 + (i % 2) * 40, 80)
    }
    }
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '🧺 果菜採收', 40, 48, 40, active3d ? '#f7fee7' : '#2a5a1a', 'left')
    const gs = this.logic.gardens
    const w = 900
    gs.forEach((garden, i) => this.drawGarden(g, garden, 40 + i * 940, 100, w, 960, active3d))
  }

  private drawGarden(g: CanvasRenderingContext2D, gd: Garden, x: number, y: number, w: number, h: number, active3d: boolean) {
    const cx = x + w / 2
    draw.roundRect(g, x, y, w, h, 32, active3d ? undefined : 'rgba(255,255,255,0.35)', gd.team.color, 6)
    draw.roundRect(g, x, y, w, 76, 32, gd.team.color)
    draw.text(g, gd.team.name, x + 30, y + 38, 40, '#fff', 'left')
    draw.text(g, `🚚 出貨 ${gd.shipped}`, x + w - 30, y + 38, 38, '#fff', 'right')

    // 訂單板
    const need = this.logic.need(gd)
    if(!active3d){
      draw.roundRect(g, x + 40, y + 100, w - 80, 220, 24, '#7a4a2a', '#4a2a12', 6)
      draw.roundRect(g, x + 56, y + 116, w - 112, 188, 16, '#fff8e6')
    }
    draw.text(g, `訂單 #${gd.order + 1}　需要`, cx, y + 150, 32, '#7a4a2a')
    const kinds = [0, 1, 2].filter((k) => need[k] > 0)
    const slotW = (w - 160) / kinds.length
    kinds.forEach((k, j) => {
      const sx = x + 80 + slotW * j + slotW / 2
      const n = need[k]
      const have = gd.basket[k]
      for (let q = 0; q < n; q++) {
        const ix = sx + (q - (n - 1) / 2) * 62
        g.globalAlpha = q < have ? 1 : 0.25
        if(!active3d || q>=have)draw.text(g, KINDS[k].emoji, ix, y + 222, 52)
        g.globalAlpha = 1
      }
      draw.text(g, `${have} / ${n}`, sx, y + 278, 28, have === n ? '#2a8a3a' : '#7a4a2a')
    })
    // 剛出貨
    if (this.now - gd.lastShipAt < 0.8) {
      const t = (this.now - gd.lastShipAt) / 0.8
      draw.text(g, '🚚💨 出貨！', cx + t * 200, y + 210, 60, '#ff6a00')
    }

    // 菜園：三種蔬果各一排
    const fieldTop = y + 350
    if(!active3d){
    draw.roundRect(g, x + 40, fieldTop, w - 80, 360, 24, '#8b5a2b')
    KINDS.forEach((kd, k) => {
      const ry = fieldTop + 60 + k * 115
      draw.roundRect(g, x + 60, ry - 40, w - 120, 80, 40, '#6e4420')
      for (let p = 0; p < 8; p++) {
        const px = x + 110 + p * ((w - 220) / 7)
        const sway = Math.sin(this.now * 3 + p + k) * 4
        draw.text(g, kd.emoji, px + sway, ry, 46)
      }
    })
    }
    // 採收／爛掉動畫
    this.fx
      .filter((f) => f.teamId === gd.team.id && this.now - f.at < 0.7)
      .forEach((f, n) => {
        const t = (this.now - f.at) / 0.7
        const fx = x + 200 + ((n * 137) % (w - 400))
        const fy = fieldTop + 60 + f.kind * 115 - t * 300
        g.globalAlpha = 1 - t
        if(!active3d||f.rot)draw.text(g, f.rot ? '🤢' : KINDS[f.kind].emoji, fx, fy, 60)
        if (f.rot) draw.text(g, `-${this.logic.rotPenalty}`, fx + 50, fy - 20, 36, '#d00')
        g.globalAlpha = 1
      })

    // 爛掉堆
    if (active3d) draw.text(g, `🗑️ 爛掉 ${gd.rot}`, cx, y + 38, 34, '#fff')
    else draw.text(g, `🗑️ 爛掉 ${gd.rot}`, x + 50, y + 750, 32, '#7a2a2a', 'left')

    // 隊員與分工
    const ms = gd.team.members
    const cols = Math.min(4, ms.length)
    const cw = (w - 60) / cols
    ms.forEach((id, k) => {
      const pl = this.ctx.player(id)
      if (!pl) return
      const mx = x + 30 + cw * (k % cols) + cw / 2
      const my = y + 820 + Math.floor(k / cols) * 80
      const rowH = ms.length > 4 ? 0.7 : 1
      if(!active3d)draw.avatar(g, pl, mx - 60, my, 30 * rowH)
      const roles = (this.logic.roles.get(id) ?? []).map((r) => KINDS[r].emoji).join('')
      if(!active3d)draw.text(g, pl.name, mx - 20, my - 14, 22, '#2a3a1a', 'left')
      if (active3d) {
        // 名牌放在腳下，右側是這個人負責採的蔬果
        draw.roundRect(g, mx - 60 - 60, my + 74, 120, 38, 19, 'rgba(15, 23, 42, 0.82)', pl.hex, 3)
        draw.text(g, pl.name, mx - 60, my + 94, 24, '#ffffff', 'center', 800, 108)
        draw.text(g, roles, mx + 2, my + 24, 40, '#ffffff', 'left')
      } else draw.text(g, roles, mx - 20, my + 16, 24, '#2a3a1a', 'left')
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected(playerId: string) {
    if (!this.ended) this.logic.setConnected(playerId, false).forEach(id => this.sendPlayer(id))
  }
  onPlayerReconnected(playerId: string) {
    if (!this.ended) this.logic.setConnected(playerId, true).forEach(id => this.sendPlayer(id))
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return {
      scores: this.logic.scores(),
      teams: teams.teamMap(this.logic.gardens.map((g) => g.team)),
      details: this.logic.details(),
    }
  }

  destroy() { this.scene?.dispose() }
}

export default defineGame({
  gameId: '092-produce-pick',
  thumbnail: '🥕',
  instructions: [
    '兩隊各有一片菜園，照訂單板採收：例如「需要 3🥕 2🍅 1🥬」',
    '每人手機只有自己負責的蔬果按鈕，按一下採 1 個；湊齊訂單自動出貨',
    `已經夠了還採會爛掉（扣 ${ROT_PENALTY}（預設） 分），跟隊友喊清楚！出貨越多越好`,
  ],
  controller: { type: 'multi-button', columns: 1 },
  scoring: { unit: '分' },
  create: (ctx) => new ProducePick(ctx),
})
