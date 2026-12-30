import { defineGame, draw, type Canvas2D, type ControllerState, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { choice, JuiceLogic, ORDER_TIME, STATION_NAME, TEAM_BONUS, type Order } from './logic'
import { JuiceScene } from './scene3d'

const SEND_GAP = 0.3
const STATION_X = [420, 960, 1500]
const STATION_ICON = ['🧃', '🍾', '🚚']
const FRUIT: Record<string, string> = { orange: '🍊', apple: '🍎' }
const SIZE: Record<string, string> = { big: '大瓶', small: '小瓶' }
const SHOP: Record<string, string> = { shopA: 'A 店', shopB: 'B 店' }

class JuiceWorks implements MiniGame {
  private logic!: JuiceLogic
  private c!: Canvas2D
  private scene?: JuiceScene
  private now = 0
  private over = false
  private shiftBannerAt = -9
  private pressAt = new Map<string, number>()
  private sent = new Map<string, { key: string; at: number }>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new JuiceLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.orderSeconds,
    )
    this.scene=new JuiceScene(this.ctx)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents='none'
  }

  start() {
    this.syncPhones()
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press' || this.over) return
    const r = this.logic.press(input.playerId, String(input.inputData?.id ?? ''), this.now)
    if (r.kind === 'ok') {
      this.pressAt.set(input.playerId, this.now)
      if (r.completed) this.ctx.audio.success()
      else this.ctx.audio.beep(520 + r.order.step * 120, 0.08, 'triangle', 0.15)
    } else if (r.kind === 'wrong') {
      this.ctx.audio.fail()
    }
  }

  update(dt: number, now: number) {
    this.now = now
    if (!this.over) {
      const ev = this.logic.tick(now)
      if (ev.timeout) this.ctx.audio.fail()
      if (ev.shifted) {
        this.shiftBannerAt = now
        this.ctx.audio.whoosh()
      }
      if (this.logic.isOver(now)) {
        this.over = true
        this.ctx.sendToPlayers({ prompt: `⏰ 收工！全隊完成 ${this.logic.completed} 單`, locked: true })
        this.ctx.end()
      } else this.syncPhones()
    }
    if(this.scene?.engine.renderer)this.scene.update(dt,now,this.logic,this.pressAt)
    this.render()
  }

  /** 每人手機：自己站的按鈕＋是否輪到你；內容變了才送，同一人至少隔 300ms */
  private syncPhones() {
    const o = this.logic.current(this.now)
    for (const p of this.ctx.players) {
      const st = this.logic.stationsOf(p.id)
      if (!st.length) continue
      const names = st.map((s) => STATION_NAME[s]).join('＋')
      let prompt: string
      if (!o) prompt = `${names}｜下一單準備中…`
      else if (st.includes(o.step as 0)) prompt = `${names}｜輪到你了！看訂單板`
      else prompt = `${names}｜等${STATION_NAME[o.step]}…`
      if (this.now - this.shiftBannerAt < 2) prompt = `🔄 換班！你現在是${names}`
      const state: ControllerState = {
        prompt,
        buttons: this.logic.buttonsOf(p.id).map((c) => ({ id: c.id, label: c.label, color: c.color })),
        columns: 2,
        score: `正確 ${this.logic.ops.get(p.id)} 次・全隊 ${this.logic.completed} 單`,
        locked: false,
      }
      const key = JSON.stringify(state)
      const last = this.sent.get(p.id)
      // 換班時按鈕會變，key 不同所以一定會送；太快的話下一幀再送（同一人仍至少隔 300ms）
      if (last && (last.key === key || this.now - last.at < SEND_GAP)) continue
      this.sent.set(p.id, { key, at: this.now })
      this.ctx.sendToPlayers(state, [p.id])
    }
  }

  private render() {
    const { g } = this.c
    if(this.scene?.engine.renderer)g.clearRect(0,0,this.c.width,this.c.height)
    else draw.clear(g, '#fff4c2', '#ffc46b')
    draw.text(g, '🧃 果汁工廠', 40, 47, 40, '#6a3a00', 'left')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.roundRect(g, 1270, 24, 530, 44, 22, 'rgba(0,0,0,0.3)') // 右上角留給設定齒輪
    draw.text(g, `✅ ${this.logic.completed} 單　❌ ${this.logic.scrapped} 單　全員 +${this.logic.completed * TEAM_BONUS}`, 1535, 47, 26, '#fff')

    this.drawOrders()
    this.drawLine()
    this.drawWorkers()

    const last = this.logic.lastFinished()
    if (last && !this.over) {
      const at = last.doneAt ?? last.scrappedAt!
      if (this.now - at < 1) {
        const ok = last.doneAt !== null
        const msg = ok ? `🎉 第 ${last.no} 單出貨！` : last.scrapReason === 'timeout' ? `⌛ 第 ${last.no} 單逾時作廢` : `💥 第 ${last.no} 單做錯作廢`
        // 放在工人名牌下方的地板，不蓋住工作台
        draw.roundRect(g, 610, 966, 700, 92, 46, ok ? 'rgba(30,150,80,0.9)' : 'rgba(200,40,40,0.9)')
        draw.text(g, msg, 960, 1012, 46, '#fff')
      }
    }
    if (this.now - this.shiftBannerAt < 2 && !this.over) {
      draw.roundRect(g, 560, 966, 800, 92, 46, 'rgba(60,40,140,0.9)')
      draw.text(g, '🔄 換班！看手機上的新按鈕', 960, 1012, 46, '#fff')
    }
    if (this.over) {
      draw.roundRect(g, 560, 400, 800, 180, 40, 'rgba(0,0,0,0.65)')
      draw.text(g, '⏰ 收工！', 960, 460, 70, '#ffd23f')
      draw.text(g, `全隊完成 ${this.logic.completed} 單，每人 +${this.logic.completed * TEAM_BONUS}`, 960, 540, 40, '#fff')
    }
  }

  private orderText(o: Order) {
    return { fruit: FRUIT[o.need[0]], size: SIZE[o.need[1]], shop: SHOP[o.need[2]] }
  }

  /** 訂單板：目前這張大卡＋後面兩張小卡 */
  private drawOrders() {
    const { g } = this.c
    draw.roundRect(g, 260, 90, 1400, 250, 30, '#5a3a1a')
    draw.text(g, '📋 訂單板', 300, 120, 30, '#ffd23f', 'left')
    const list = this.logic.upcoming(3)
    const cur = this.logic.current(this.now)
    list.forEach((o, i) => {
      const t = this.orderText(o)
      if (i === 0) {
        const x = 300
        const y = 145
        draw.roundRect(g, x, y, 760, 175, 24, '#fffdf2', cur ? '#ffd23f' : '#ccc', 8)
        draw.text(g, `#${o.no}`, x + 30, y + 40, 30, '#8a5a20', 'left')
        const parts = [`${t.fruit} ${o.need[0] === 'orange' ? '橘子汁' : '蘋果汁'}`, `${t.size}`, `送 ${t.shop}`]
        parts.forEach((s, k) => {
          const done = o.step > k
          const active = cur === o && o.step === k
          const cx = x + 130 + k * 230
          draw.roundRect(g, cx - 100, y + 70, 200, 80, 20, done ? '#3ddc84' : active ? '#ffd23f' : '#f0e6d0')
          draw.text(g, (done ? '✔ ' : '') + s, cx, y + 110, 34, '#2a1a00')
        })
        if (cur) {
          const left = Math.max(0, this.logic.orderSeconds - (this.now - o.startAt))
          const ratio = left / this.logic.orderSeconds
          draw.roundRect(g, x + 120, y + 22, 600, 22, 11, 'rgba(0,0,0,0.15)')
          draw.roundRect(g, x + 120, y + 22, Math.max(10, 600 * ratio), 22, 11, ratio < 0.3 ? '#ff4d4d' : '#2ec27e')
        }
      } else {
        const x = 1090 + (i - 1) * 280
        draw.roundRect(g, x, 160, 260, 150, 20, 'rgba(255,253,242,0.7)')
        draw.text(g, `#${o.no}`, x + 20, 190, 24, '#8a5a20', 'left')
        draw.text(g, `${t.fruit} ${t.size}`, x + 130, 235, 32, '#2a1a00')
        draw.text(g, `送 ${t.shop}`, x + 130, 280, 28, '#2a1a00')
      }
    })
  }

  /** 流水線：三站＋輸送帶上的瓶子 */
  private drawLine() {
    const { g } = this.c
    const cur = this.logic.current(this.now)
    const active3d=!!this.scene?.engine.renderer
    if(!active3d){
    // 輸送帶
    draw.roundRect(g, 150, 640, 1620, 50, 25, '#555')
    const off = (this.now * 120) % 60
    g.fillStyle = '#888'
    for (let x = 160 + off; x < 1760; x += 60) g.fillRect(x, 655, 30, 20)
    }
    STATION_X.forEach((x, s) => {
      const active = cur?.step === s
      if(!active3d)draw.roundRect(g, x - 210, 380, 420, 250, 30, active ? '#fff6b0' : '#ffffff', active ? '#ff9f1c' : '#d8b98a', active ? 10 : 5)
      draw.text(g, `${STATION_ICON[s]} ${STATION_NAME[s]}`, x, 420, 38, '#6a3a00')
      if (active) draw.text(g, '⬇ 輪到這站', x, 600, 28, '#d35400')
    })
    // 瓶子：在目前步驟的站上
    if (cur&&!active3d) {
      const x = STATION_X[Math.min(2, cur.step)]
      const bob = Math.sin(this.now * 6) * 6
      const big = cur.step >= 2 && cur.need[1] === 'big'
      const h = cur.step >= 2 ? (big ? 120 : 80) : 90
      // 已榨好的顏色
      const juice = cur.step >= 1 ? (cur.need[0] === 'orange' ? '#ff9f1c' : '#e63946') : 'rgba(255,255,255,0.4)'
      draw.roundRect(g, x - 35, 560 - h + bob, 70, h, 16, juice, '#3d4f69', 5)
      if (cur.step === 0) draw.text(g, `${FRUIT[cur.need[0]]}❓`, x, 500 + bob, 50)
    }
  }

  /** 各站的員工 */
  private drawWorkers() {
    const { g } = this.c
    const byStation: string[][] = [[], [], []]
    for (const p of this.ctx.players) for (const s of this.logic.stationsOf(p.id)) byStation[s].push(p.id)
    byStation.forEach((list, s) => {
      const cx = STATION_X[s]
      const w = 440 / Math.max(1, list.length)
      const r = Math.min(40, w * 0.3)
      list.forEach((id, k) => {
        const p = this.ctx.player(id)!
        const x = cx - 220 + w * k + w / 2
        const hop = this.now - (this.pressAt.get(id) ?? -9) < 0.15 ? -14 : 0
        if(!this.scene?.engine.renderer)draw.avatar(g, p, x, 800 + hop, r)
        // 踩在地板上的名牌要離開腳邊，木紋上也要看得清楚
        const size = Math.min(28, w * 0.18), pw = Math.min(170, w * 0.92)
        draw.roundRect(g, x - pw / 2, 880, pw, 78, 18, 'rgba(15, 23, 42, 0.82)', p.hex, 3)
        draw.text(g, p.name, x, 902, size, '#ffffff', 'center', 800, pw - 14)
        draw.text(g, `✔ ${this.logic.ops.get(id)}`, x, 936, size, '#6ee787')
        if (this.logic.stationsOf(id).length > 1) draw.text(g, '兼', x + r, 800 - r, 24, '#d35400')
      })
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected(id: string) {
    this.logic.setConnected(id, false)
    this.sent.delete(id)
  }
  onPlayerReconnected(id: string) {
    this.logic.setConnected(id, true)
    this.sent.delete(id)
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy(){this.scene?.dispose()}
}

// 預設按鈕（真正的按鈕在開始時依分站送到每支手機）
const DEFAULT_BUTTONS = ['orange', 'apple'].map((id) => {
  const c = choice(id)!
  return { id: c.id, label: c.label, color: c.color }
})

export default defineGame({
  gameId: '106-juice-works',
  thumbnail: '🧃',
  instructions: [
    '全員合作經營果汁流水線：榨汁 → 裝瓶 → 出貨，手機會顯示你負責的站',
    '看訂單板，輪到你的站時按下對的按鈕（品項／瓶型／店家）；按錯整單作廢',
    `每單 ${ORDER_TIME}（預設） 秒內要做完，回合過半會換班`,
    `個人分數 = 完成訂單中你做對的次數；全隊每完成一單，每人再 +${TEAM_BONUS}`,
  ],
  controller: { type: 'multi-button', buttons: DEFAULT_BUTTONS, columns: 2 },
  scoring: { unit: '分' },
  create: (ctx) => new JuiceWorks(ctx),
})
