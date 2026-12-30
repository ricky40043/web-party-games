import { defineGame, draw, type Canvas2D, type ControllerState, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { MIN_POWER, PART_COUNT, SHIELD_TIME, STUN, WIN_BONUS, WrenchLogic } from './logic'
import { RobotScene } from './scene3d'

const SEND_GAP = 0.3
const PART_NAMES = ['頭頂螺栓', '左肩螺栓', '右肩螺栓', '胸口螺栓', '左膝螺栓', '右膝螺栓']
const NUM = ['①', '②', '③', '④', '⑤', '⑥']
// 6 個零件在機器人身上的位置（1920×1080）
const POS = [
  { x: 960, y: 190 },
  { x: 700, y: 400 },
  { x: 1220, y: 400 },
  { x: 960, y: 520 },
  { x: 850, y: 840 },
  { x: 1070, y: 840 },
]

interface Fx {
  part: number
  text: string
  color: string
  at: number
}

class WrenchWreck implements MiniGame {
  private logic!: WrenchLogic
  private c!: Canvas2D
  private scene?: RobotScene
  private now = 0
  private over = false
  private fx: Fx[] = []
  private hitAt = new Map<string, number>()
  private partShake: number[] = Array(PART_COUNT).fill(-9)
  private flash = new Map<string, { text: string; at: number }>()
  private sent = new Map<string, { key: string; at: number }>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new WrenchLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.victoryBonus,
    )
    this.scene=new RobotScene(this.ctx)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents='none'
  }

  start() {
    this.syncPhones(true)
  }

  private inputGameTime(input: PlayerInput) {
    const lag = Math.max(0, Math.min(0.5, (this.ctx.now() - this.ctx.inputTime(input)) / 1000))
    return Math.max(0, this.now - lag)
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'swing' || this.over) return
    const power = Number(input.inputData?.power)
    const id = input.playerId
    const r = this.logic.swing(id, power, this.inputGameTime(input))
    switch (r.kind) {
      case 'blocked':
        this.ctx.audio.fail()
        this.flash.set(id, { text: '⚡ 敲到護盾，暈了！', at: this.now })
        break
      case 'weak':
        this.ctx.audio.beep(200, 0.06, 'triangle', 0.1)
        this.flash.set(id, { text: '💨 力道不夠，再用力！', at: this.now })
        break
      case 'hit': {
        this.hitAt.set(id, this.now)
        this.partShake[r.part] = this.now
        const p = this.ctx.player(id)!
        this.fx.push({ part: r.part, text: `-${r.dmg}`, color: p.hex, at: this.now })
        if (this.fx.length > 50) this.fx.shift()
        if (r.broke) {
          this.ctx.audio.success()
          this.flash.set(id, { text: `🔩 ${PART_NAMES[r.part]}掉了！`, at: this.now })
        } else this.ctx.audio.hit()
        break
      }
    }
  }

  update(dt: number, now: number) {
    this.now = now
    if (!this.over) {
      if (this.logic.isOver(now)) {
        this.over = true
        const win = this.logic.wonAt !== null
        this.ctx.sendToPlayers({ prompt: win ? '🎉 機器人拆光了！' : '⏰ 時間到！', locked: true })
        this.ctx.end()
      } else this.syncPhones(false)
    }
    if(this.scene?.engine.renderer)this.scene.update(dt,now,this.logic,this.over,this.partShake)
    this.render()
  }

  /** 手機提示：內容變了才送，同一人至少隔 300ms */
  private syncPhones(force: boolean) {
    const shield = this.logic.shieldAt(this.now)
    const warn = this.logic.shieldWarnAt(this.now)
    for (const p of this.ctx.players) {
      const m = this.logic.mechs.get(p.id)!
      const f = this.flash.get(p.id)
      let state: ControllerState
      if (this.logic.isStunned(p.id, this.now)) state = { prompt: '💫 暈了！等一下…', locked: true }
      else if (shield) state = { prompt: '🛑 護盾中！停手！敲了會暈', locked: false }
      else if (warn) state = { prompt: '⚠ 護盾快開了，準備停手！', locked: false }
      else if (f && this.now - f.at < 0.8) state = { prompt: f.text, locked: false }
      else if (m.part < 0) state = { prompt: '全部拆光了！', locked: false }
      else {
        const b = this.logic.bolts[m.part]
        state = { prompt: `🔧 敲 ${NUM[m.part]} ${PART_NAMES[m.part]}（剩 ${b.hp} HP）`, locked: false }
      }
      state.score = `敲掉 ${m.damage} HP`
      const key = JSON.stringify(state)
      const last = this.sent.get(p.id)
      if (!force && last && (last.key === key || this.now - last.at < SEND_GAP)) continue
      this.sent.set(p.id, { key, at: this.now })
      this.ctx.sendToPlayers(state, [p.id])
    }
  }

  private render() {
    const { g } = this.c
    const shield = !this.over && this.logic.shieldAt(this.now)
    const warn = !this.over && this.logic.shieldWarnAt(this.now)
    const active3d=!!this.scene?.engine.renderer
    if(active3d)g.clearRect(0,0,this.c.width,this.c.height)
    else draw.clear(g, '#ffe7a8', '#ffb067')
    // 工廠地板
    g.fillStyle = '#8a6a4a'
    g.fillRect(0, 960, 1920, 120)
    g.fillStyle = '#ffd23f'
    for (let x = -40; x < 1920; x += 120) {
      g.beginPath()
      g.moveTo(x, 960)
      g.lineTo(x + 60, 960)
      g.lineTo(x + 30, 1000)
      g.lineTo(x - 30, 1000)
      g.fill()
    }
    draw.text(g, '🔧 扳手機器人', 40, 47, 40, '#5a2a00', 'left')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    const alive = this.logic.aliveParts().length
    draw.roundRect(g, 1300, 24, 500, 44, 22, 'rgba(0,0,0,0.35)') // 右上角留給設定齒輪
    draw.text(g, `🔩 剩 ${alive} / ${PART_COUNT} 個零件`, 1550, 47, 28, '#fff')

    if(!active3d)this.drawRobot(shield)
    else for(let i=0;i<PART_COUNT;i++){
      const b=this.logic.bolts[i],pos=POS[i];if(b.fellAt!==null)continue
      draw.text(g,NUM[i],pos.x,pos.y,42,'#3d4f69')
      draw.roundRect(g,pos.x-60,pos.y+62,120,16,8,'rgba(0,0,0,0.4)')
      draw.roundRect(g,pos.x-60,pos.y+62,Math.max(4,120*b.hp/b.maxHp),16,8,b.hp/b.maxHp<0.3?'#ff4d4d':'#3ddc84')
    }

    if (shield) {
      if(!active3d){
      g.globalAlpha = 0.25 + 0.15 * Math.sin(this.now * 12)
      g.fillStyle = '#4cc9f0'
      g.beginPath()
      g.ellipse(960, 540, 520, 470, 0, 0, Math.PI * 2)
      g.fill()
      g.globalAlpha = 1
      g.strokeStyle = '#00a6d6'
      g.lineWidth = 10
      g.beginPath()
      g.ellipse(960, 540, 520, 470, 0, 0, Math.PI * 2)
      g.stroke()
      }
      draw.roundRect(g, 610, 110, 700, 80, 40, 'rgba(0,60,100,0.85)')
      draw.text(g, `🛑 護盾中！停手！（${SHIELD_TIME}秒）`, 960, 150, 44, '#fff')
    } else if (warn) {
      draw.roundRect(g, 610, 110, 700, 80, 40, 'rgba(200,80,0,0.85)')
      draw.text(g, '⚠ 護盾即將展開，準備停手！', 960, 150, 40, '#fff')
    }

    // 傷害數字
    this.fx = this.fx.filter((f) => this.now - f.at < 0.8)
    for (const f of this.fx) {
      const k = (this.now - f.at) / 0.8
      const pos = POS[f.part]
      g.globalAlpha = 1 - k
      draw.text(g, f.text, pos.x + 90, pos.y - 40 - k * 60, 40, f.color)
    }
    g.globalAlpha = 1

    this.drawSidebars()

    if (this.over) {
      const win = this.logic.wonAt !== null
      draw.roundRect(g, 560, 430, 800, 180, 40, 'rgba(0,0,0,0.65)')
      draw.text(g, win ? '🎉 機器人拆光了！' : '⏰ 時間到！', 960, 490, 70, '#ffd23f')
      draw.text(g, win ? `全員 +${this.logic.victoryBonus} 分` : `還剩 ${alive} 個零件`, 960, 570, 40, '#fff')
    }
  }

  /** 原創方塊機器人：灰藍色身體、天線、圓眼 */
  private drawRobot(shield: boolean) {
    const { g } = this.c
    const sway = Math.sin(this.now * 1.5) * 6
    g.save()
    g.translate(0, sway)
    const metal = '#8fa3bf'
    const darkMetal = '#5b6f8c'
    // 腿
    draw.roundRect(g, 800, 700, 100, 260, 20, darkMetal)
    draw.roundRect(g, 1020, 700, 100, 260, 20, darkMetal)
    // 手臂
    draw.roundRect(g, 560, 380, 110, 340, 40, darkMetal)
    draw.roundRect(g, 1250, 380, 110, 340, 40, darkMetal)
    // 身體
    draw.roundRect(g, 680, 330, 560, 400, 50, metal, '#3d4f69', 8)
    // 頭
    draw.roundRect(g, 790, 150, 340, 200, 40, metal, '#3d4f69', 8)
    g.strokeStyle = '#3d4f69'
    g.lineWidth = 8
    g.beginPath()
    g.moveTo(960, 150)
    g.lineTo(960, 100)
    g.stroke()
    g.fillStyle = shield ? '#4cc9f0' : '#ff4d4d'
    g.beginPath()
    g.arc(960, 92, 16, 0, Math.PI * 2)
    g.fill()
    // 眼睛
    const eye = shield ? '#4cc9f0' : '#ffd23f'
    g.fillStyle = eye
    g.beginPath()
    g.arc(890, 250, 30, 0, Math.PI * 2)
    g.arc(1030, 250, 30, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#1b1340'
    g.beginPath()
    g.arc(890 + Math.sin(this.now) * 8, 250, 12, 0, Math.PI * 2)
    g.arc(1030 + Math.sin(this.now) * 8, 250, 12, 0, Math.PI * 2)
    g.fill()
    // 螺栓零件
    for (let i = 0; i < PART_COUNT; i++) this.drawBolt(i)
    g.restore()
  }

  private drawBolt(i: number) {
    const { g } = this.c
    const b = this.logic.bolts[i]
    const pos = POS[i]
    if (b.fellAt !== null) {
      // 掉落動畫：往下掉並淡出
      const k = Math.min(1, (this.now - b.fellAt) / 0.8)
      if (k < 1) {
        g.globalAlpha = 1 - k
        draw.text(g, '🔩', pos.x, pos.y + k * 300, 70)
        g.globalAlpha = 1
      }
      g.fillStyle = 'rgba(0,0,0,0.5)'
      g.beginPath()
      g.arc(pos.x, pos.y, 30, 0, Math.PI * 2)
      g.fill()
      return
    }
    const shake = this.now - this.partShake[i] < 0.12 ? Math.sin(this.now * 140) * 8 : 0
    const assigned = this.ctx.players.filter((p) => this.logic.mechs.get(p.id)!.part === i)
    const x = pos.x + shake
    // 被分配到的零件發亮
    if (assigned.length) {
      g.fillStyle = `rgba(255,230,80,${0.35 + 0.2 * Math.sin(this.now * 6)})`
      g.beginPath()
      g.arc(x, pos.y, 78, 0, Math.PI * 2)
      g.fill()
    }
    // 六角螺帽
    g.fillStyle = '#c9ced6'
    g.strokeStyle = '#3d4f69'
    g.lineWidth = 6
    g.beginPath()
    for (let k = 0; k < 6; k++) {
      const a = (Math.PI / 3) * k + Math.PI / 6
      const px = x + Math.cos(a) * 54
      const py = pos.y + Math.sin(a) * 54
      if (k === 0) g.moveTo(px, py)
      else g.lineTo(px, py)
    }
    g.closePath()
    g.fill()
    g.stroke()
    draw.text(g, NUM[i], x, pos.y, 44, '#3d4f69')
    // HP 條
    const ratio = b.hp / b.maxHp
    draw.roundRect(g, x - 60, pos.y + 62, 120, 16, 8, 'rgba(0,0,0,0.4)')
    draw.roundRect(g, x - 60, pos.y + 62, Math.max(4, 120 * ratio), 16, 8, ratio < 0.3 ? '#ff4d4d' : '#3ddc84')
    // 被分配的玩家頭像
    assigned.forEach((p, k) => {
      const ax = x - 58 + k * 40
      const hop = this.now - (this.hitAt.get(p.id) ?? -9) < 0.15 ? -10 : 0
      draw.avatar(g, p, ax - 40, pos.y - 66 + hop, 22)
    })
  }

  /** 左右兩側的玩家清單：名字、分配零件、傷害、暈眩 */
  private drawSidebars() {
    const { g } = this.c
    const n = this.ctx.players.length
    const perSide = Math.ceil(n / 2)
    const rowH = Math.min(200, 820 / perSide)
    this.ctx.players.forEach((p, i) => {
      const left = i < perSide
      const row = left ? i : i - perSide
      const x = left ? 30 : draw.safeRight(120, 940) - 440
      const y = 120 + row * rowH
      const m = this.logic.mechs.get(p.id)!
      draw.roundRect(g, x, y, 440, rowH - 14, 24, 'rgba(255,255,255,0.75)', p.hex, 5)
      const cy = y + (rowH - 14) / 2
      draw.avatar(g, p, x + 50, cy, Math.min(36, rowH * 0.25))
      draw.text(g, p.name, x + 100, cy - rowH * 0.15, Math.min(30, rowH * 0.18), '#2a1a00', 'left', 800, 325)
      const target = m.part >= 0 ? `${NUM[m.part]} ${PART_NAMES[m.part]}` : '—'
      draw.text(g, `🔧 ${target}　${m.damage} HP`, x + 100, cy + rowH * 0.15, Math.min(26, rowH * 0.15), '#5a3a10', 'left', 700)
      if (this.logic.isStunned(p.id, this.now) && !this.over) draw.text(g, '💫', x + 400, cy, 40)
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 揮動是單次輸入，沒有連續狀態
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy(){this.scene?.dispose()}
}

export default defineGame({
  gameId: '103-wrench-wreck',
  thumbnail: '🔧',
  instructions: [
    '全員合作拆掉巨大機器人身上的 6 個螺栓！手機會告訴你要敲哪一個',
    `用力揮動手機（力道要 ${Math.round(MIN_POWER * 100)}% 以上）才算敲到，零件 HP 歸零就會掉下來`,
    `機器人開「護盾」時要停手，敲了反而自己暈 ${STUN} 秒`,
    `個人分數 = 敲掉的 HP；全部拆光全員再 +${WIN_BONUS}（預設）`,
  ],
  controller: { type: 'swing', swingDirection: 'any', safetyNotice: true },
  scoring: { unit: 'HP' },
  create: (ctx) => new WrenchWreck(ctx),
})
