import { defineGame, draw, type Canvas2D, type ControllerState, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { DEFEAT_BONUS, DragonLogic, FIRE_DIRS, FIRE_WARN, GLOW_PERIOD, PART_NAME, PARTS, STUN, type Part } from './logic'
import { DragonScene } from './scene3d'

const SEND_GAP = 0.3
const BUTTONS = [
  { id: 'head', label: '🐲 頭', color: '#ff4d6d' },
  { id: 'wing', label: '🪽 翅膀', color: '#3a86ff' },
  { id: 'tail', label: '🦎 尾巴', color: '#2ec27e' },
  { id: 'shield', label: '🛡 防禦', color: '#9b5de5' },
]
// 三個部位在畫面上的位置（給命中特效用）
const PART_POS: Record<Part, { x: number; y: number }> = {
  head: { x: 1300, y: 330 },
  wing: { x: 900, y: 300 },
  tail: { x: 520, y: 640 },
}

interface Pop {
  x: number
  y: number
  text: string
  color: string
  at: number
}

class DragonRaid implements MiniGame {
  private logic!: DragonLogic
  private c!: Canvas2D
  private scene?: DragonScene
  private now = 0
  private over = false
  private pops: Pop[] = []
  private hitFlash = -9
  private sent = new Map<string, { key: string; at: number }>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new DragonLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )
    this.scene=new DragonScene(this.ctx)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents='none'
  }

  start() {
    this.ctx.sendToPlayers({ buttons: BUTTONS, columns: 2, prompt: '看大螢幕，打發亮的部位！', locked: false })
  }

  /** 輸入發生時的遊戲時間（扣掉網路延遲，最多補 0.5 秒） */
  private inputGameTime(input: PlayerInput) {
    const lag = Math.max(0, Math.min(0.5, (this.ctx.now() - this.ctx.inputTime(input)) / 1000))
    return Math.max(0, this.now - lag)
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press' || this.over) return
    const id = String(input.inputData?.id ?? '')
    const t = this.inputGameTime(input)
    if (id === 'shield') {
      if (this.logic.shield(input.playerId, t)) this.ctx.audio.beep(660, 0.08, 'square', 0.15)
      return
    }
    if (!PARTS.includes(id as Part)) return
    const r = this.logic.attack(input.playerId, id as Part, t)
    if (r.kind !== 'hit') return
    const p = this.ctx.player(input.playerId)!
    const pos = PART_POS[id as Part]
    this.pops.push({
      x: pos.x + (Math.random() - 0.5) * 160,
      y: pos.y + (Math.random() - 0.5) * 80,
      text: `${r.glow ? '💥' : ''}${r.dmg}`,
      color: r.glow ? '#ffd23f' : p.hex,
      at: this.now,
    })
    if (this.pops.length > 60) this.pops.shift()
    if (r.glow) {
      this.hitFlash = this.now
      this.ctx.audio.hit()
    } else this.ctx.audio.beep(220, 0.05, 'triangle', 0.08)
    if (r.killed) this.ctx.audio.success()
  }

  update(dt: number, now: number) {
    this.now = now
    if (!this.over) {
      const burned = this.logic.tick(now)
      if (burned.length) this.ctx.audio.fail()
      if (this.logic.isOver(now)) {
        this.over = true
        const win = this.logic.defeatedAt !== null
        this.ctx.sendToPlayers({ prompt: win ? '🎉 巨龍倒下了！' : '⏰ 時間到，巨龍飛走了…', locked: true })
        this.ctx.end()
      } else {
        this.syncPhones()
      }
    }
    if(this.scene?.engine.renderer)this.scene.update(dt,now,this.logic,this.over,this.hitFlash)
    this.render()
  }

  /** 每人手機的提示：內容變了才送，同一人至少隔 300ms */
  private syncPhones() {
    const warn = this.logic.warningAt(this.now)
    const glow = this.logic.glowAt(this.now)
    for (const p of this.ctx.players) {
      const h = this.logic.heroes.get(p.id)!
      let state: ControllerState
      if (this.logic.isStunned(p.id, this.now)) {
        state = { prompt: '🔥 被燒暈了！等一下…', locked: true }
      } else if (warn) {
        state = this.logic.hasShield(p.id, warn)
          ? { prompt: '🛡 防禦成功！繼續攻擊', locked: false }
          : { prompt: `⚠ 巨龍要往${FIRE_DIRS[warn.dir]}噴火！快按 🛡 防禦`, locked: false }
      } else {
        state = { prompt: `✨ 現在發亮：${PART_NAME[glow]}`, locked: false }
      }
      state.score = `傷害 ${Math.round(h.damage)}`
      const key = JSON.stringify(state)
      const last = this.sent.get(p.id)
      if (last && (last.key === key || this.now - last.at < SEND_GAP)) continue
      this.sent.set(p.id, { key, at: this.now })
      this.ctx.sendToPlayers(state, [p.id])
    }
  }

  private render() {
    const { g } = this.c
    const warn = this.over ? null : this.logic.warningAt(this.now)
    const breath = this.over ? null : this.logic.breathingAt(this.now)
    const active3d=!!this.scene?.engine.renderer
    if(active3d)g.clearRect(0,0,this.c.width,this.c.height)
    else {
    draw.clear(g, warn ? '#ff9a6b' : '#7ec8ff', '#3c7a3c')
    // 山與地面
    g.fillStyle = '#5e8f5e'
    g.beginPath()
    g.moveTo(0, 820)
    g.quadraticCurveTo(480, 640, 960, 800)
    g.quadraticCurveTo(1440, 640, 1920, 800)
    g.lineTo(1920, 1080)
    g.lineTo(0, 1080)
    g.fill()

    }
    draw.text(g, '🐉 巨龍討伐', 40, 47, 40, '#173a5c', 'left')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    this.drawHpBar()

    const defeated = this.logic.defeatedAt !== null
    const glow = defeated ? null : this.logic.glowAt(this.now)
    const shake = this.now - this.hitFlash < 0.12 ? Math.sin(this.now * 120) * 6 : 0
    g.save()
    if (defeated) {
      const k = Math.min(1, (this.now - this.logic.defeatedAt!) / 1.2)
      g.translate(960, 560 + k * 120)
      g.rotate(k * 0.35)
      g.translate(-960, -560)
      g.globalAlpha = 1 - k * 0.4
    }
    g.translate(shake, 0)
    if(!active3d)this.drawDragon(glow, warn?.dir ?? breath?.dir ?? 1)
    g.restore()

    if(active3d)for(const part of PARTS){
      const pos=PART_POS[part],lit=glow===part,y=pos.y+(part==='head'?145:115)
      draw.roundRect(g,pos.x-70,y-25,140,50,25,lit?'#ffd23f':'rgba(0,0,0,0.55)')
      draw.text(g,PART_NAME[part],pos.x,y,30,lit?'#3a2000':'#fff')
    }
    // 噴火預告：危險區閃爍
    if (warn) {
      const left = warn.warnAt + FIRE_WARN - this.now
      const zoneX = [80, 560, 1180][warn.dir]
      g.globalAlpha = 0.25 + 0.25 * Math.abs(Math.sin(this.now * 10))
      draw.roundRect(g, zoneX, 760, 660, 280, 30, '#ff3b1f')
      g.globalAlpha = 1
      draw.roundRect(g, 560, 120, 800, 90, 45, 'rgba(120,0,0,0.85)')
      draw.text(g, `⚠ 往${FIRE_DIRS[warn.dir]}噴火！全員按 🛡 防禦（${left.toFixed(1)}）`, 960, 165, 42, '#fff')
    }
    if (breath&&!active3d) this.drawFire(breath.dir, (this.now - breath.warnAt - FIRE_WARN) / 0.8)

    // 發亮提示
    if (glow && !warn) {
      draw.roundRect(g, 660, 120, 600, 80, 40, 'rgba(0,0,0,0.45)')
      const left = GLOW_PERIOD - (this.now % GLOW_PERIOD)
      draw.text(g, `✨ 弱點：${PART_NAME[glow]}（×3）  ${left.toFixed(1)}s`, 960, 160, 40, '#ffd23f')
    }

    // 傷害數字
    this.pops = this.pops.filter((p) => this.now - p.at < 0.9)
    for (const p of this.pops) {
      const k = (this.now - p.at) / 0.9
      g.globalAlpha = 1 - k
      draw.text(g, p.text, p.x, p.y - k * 80, 44, p.color)
    }
    g.globalAlpha = 1

    this.drawHeroes(warn)

    if (defeated) {
      draw.roundRect(g, 560, 420, 800, 180, 40, 'rgba(0,0,0,0.6)')
      draw.text(g, '🎉 討伐成功！', 960, 480, 80, '#ffd23f')
      draw.text(g, `全員 +${DEFEAT_BONUS} 分`, 960, 560, 40, '#fff')
    } else if (this.over) {
      draw.roundRect(g, 560, 420, 800, 140, 40, 'rgba(0,0,0,0.6)')
      draw.text(g, '⏰ 巨龍飛走了…', 960, 490, 70, '#fff')
    }
  }

  private drawHpBar() {
    const { g } = this.c
    const ratio = this.logic.hp / this.logic.maxHp
    draw.roundRect(g, 1320, 106, 560, 44, 22, 'rgba(0,0,0,0.35)')
    draw.roundRect(g, 1324, 110, Math.max(0, 552 * ratio), 36, 18, ratio < 0.25 ? '#ff4d4d' : '#ff7b2e')
    draw.text(g, `🐉 ${Math.ceil(this.logic.hp)} / ${this.logic.maxHp}`, 1600, 129, 28, '#fff')
  }

  /** 原創巨龍：圓胖紫色身體、橘色肚子、大翅膀、尾巴尖三角 */
  private drawDragon(glow: Part | null, dir: number) {
    const { g } = this.c
    const pulse = 0.5 + 0.5 * Math.sin(this.now * 8)
    const aura = (part: Part, x: number, y: number, r: number) => {
      if (glow !== part) return
      const grad = g.createRadialGradient(x, y, r * 0.2, x, y, r)
      grad.addColorStop(0, `rgba(255,240,120,${0.7 + 0.3 * pulse})`)
      grad.addColorStop(1, 'rgba(255,240,120,0)')
      g.fillStyle = grad
      g.beginPath()
      g.arc(x, y, r, 0, Math.PI * 2)
      g.fill()
    }
    const body = '#7b4fd6'
    const dark = '#4b2a96'
    // 光暈
    aura('wing', PART_POS.wing.x, PART_POS.wing.y, 330)
    aura('tail', PART_POS.tail.x, PART_POS.tail.y, 240)
    aura('head', PART_POS.head.x, PART_POS.head.y, 260)
    // 尾巴
    g.strokeStyle = glow === 'tail' ? '#b58cff' : body
    g.lineWidth = 70
    g.lineCap = 'round'
    const sway = Math.sin(this.now * 2) * 30
    g.beginPath()
    g.moveTo(820, 640)
    g.quadraticCurveTo(620, 720 + sway, 480, 620 + sway)
    g.stroke()
    g.fillStyle = '#ff9f1c'
    g.beginPath()
    g.moveTo(480, 560 + sway)
    g.lineTo(380, 620 + sway)
    g.lineTo(480, 680 + sway)
    g.closePath()
    g.fill()
    // 翅膀
    const flap = Math.sin(this.now * 3) * 40
    g.fillStyle = glow === 'wing' ? '#c3a3ff' : '#9b7be8'
    g.strokeStyle = dark
    g.lineWidth = 8
    g.beginPath()
    g.moveTo(900, 470)
    g.lineTo(700, 160 - flap)
    g.quadraticCurveTo(820, 220 - flap, 860, 190 - flap)
    g.quadraticCurveTo(940, 260 - flap, 1000, 210 - flap)
    g.quadraticCurveTo(1040, 330, 1060, 460)
    g.closePath()
    g.fill()
    g.stroke()
    // 身體與肚子
    g.fillStyle = body
    g.beginPath()
    g.ellipse(960, 600, 230, 170, 0, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#ffb35c'
    g.beginPath()
    g.ellipse(1000, 650, 130, 100, 0, 0, Math.PI * 2)
    g.fill()
    // 腳
    g.fillStyle = dark
    g.fillRect(840, 730, 70, 80)
    g.fillRect(1040, 730, 70, 80)
    // 脖子與頭（依噴火方位稍微轉）
    const hx = PART_POS.head.x + (dir - 1) * 50
    const hy = PART_POS.head.y
    g.strokeStyle = body
    g.lineWidth = 110
    g.beginPath()
    g.moveTo(1080, 540)
    g.quadraticCurveTo(1200, 460, hx - 40, hy + 40)
    g.stroke()
    g.fillStyle = glow === 'head' ? '#b58cff' : body
    g.beginPath()
    g.ellipse(hx, hy, 130, 100, 0, 0, Math.PI * 2)
    g.fill()
    // 角
    g.fillStyle = '#ffe08a'
    for (const s of [-1, 1]) {
      g.beginPath()
      g.moveTo(hx + s * 50 - 20, hy - 80)
      g.lineTo(hx + s * 80, hy - 170)
      g.lineTo(hx + s * 50 + 25, hy - 85)
      g.closePath()
      g.fill()
    }
    // 眼睛與鼻孔
    g.fillStyle = '#fff'
    g.beginPath()
    g.arc(hx - 40, hy - 20, 26, 0, Math.PI * 2)
    g.arc(hx + 40, hy - 20, 26, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#1b1340'
    g.beginPath()
    g.arc(hx - 40 + (dir - 1) * 8, hy - 16, 12, 0, Math.PI * 2)
    g.arc(hx + 40 + (dir - 1) * 8, hy - 16, 12, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = dark
    g.beginPath()
    g.arc(hx - 20, hy + 50, 8, 0, Math.PI * 2)
    g.arc(hx + 20, hy + 50, 8, 0, Math.PI * 2)
    g.fill()
    // 部位標籤
    for (const part of PARTS) {
      const pos = PART_POS[part]
      const lit = glow === part
      draw.roundRect(g, pos.x - 70, pos.y + (part === 'head' ? 120 : 90), 140, 50, 25, lit ? '#ffd23f' : 'rgba(0,0,0,0.4)')
      draw.text(g, PART_NAME[part], pos.x, pos.y + (part === 'head' ? 145 : 115), 30, lit ? '#3a2000' : '#fff')
    }
  }

  private drawFire(dir: number, k: number) {
    const { g } = this.c
    const sx = PART_POS.head.x + (dir - 1) * 50
    const sy = PART_POS.head.y + 60
    const tx = [410, 890, 1510][dir]
    g.globalAlpha = Math.max(0, 1 - k)
    const grad = g.createLinearGradient(sx, sy, tx, 900)
    grad.addColorStop(0, '#fff3a0')
    grad.addColorStop(0.4, '#ffb000')
    grad.addColorStop(1, '#ff3b1f')
    g.fillStyle = grad
    g.beginPath()
    g.moveTo(sx - 30, sy)
    g.lineTo(tx - 330, 1060)
    g.lineTo(tx + 330, 1060)
    g.lineTo(sx + 30, sy)
    g.closePath()
    g.fill()
    g.globalAlpha = 1
  }

  private drawHeroes(warn: ReturnType<DragonLogic['warningAt']>) {
    const { g } = this.c
    const n = this.ctx.players.length
    const slot = 1840 / n
    const r = Math.min(46, slot * 0.22)
    this.ctx.players.forEach((p, i) => {
      const h = this.logic.heroes.get(p.id)!
      const x = 40 + slot * i + slot / 2
      const y = 950
      draw.roundRect(g, x - slot / 2 + 8, 880, slot - 16, 180, 24, this.scene?.engine.renderer?'rgba(0,0,0,0.12)':'rgba(0,0,0,0.35)')
      const stunned = this.logic.isStunned(p.id, this.now) && !this.over
      const bob = this.now - h.lastAt < 0.15 ? -12 : 0
      if(!this.scene?.engine.renderer)draw.avatar(g, p, x, y + bob, r)
      if (warn && this.logic.hasShield(p.id, warn)) draw.text(g, '🛡', x + r, y - r, 40)
      if (stunned) {
        draw.text(g, '💫', x, y - r - 16, 40)
        const left = h.stunnedUntil - this.now
        draw.text(g, `暈 ${left.toFixed(1)}s`, x, y - r - 52, 24, '#ffd0d0')
      }
      draw.text(g, p.name, x, 1012, Math.min(28, slot * 0.14), '#fff')
      draw.text(g, `${Math.round(h.damage)}`, x, 1046, Math.min(30, slot * 0.15), '#ffd23f')
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 都是單次按鍵，沒有連續狀態
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy(){this.scene?.dispose()}
}

export default defineGame({
  gameId: '101-dragon-raid',
  thumbnail: '🐉',
  instructions: [
    '全員合作打倒巨龍！手機上的頭／翅膀／尾巴對應巨龍的三個部位',
    `部位每 ${GLOW_PERIOD} 秒輪流發亮：打亮的傷害 ×3，打暗的只有 ×0.5`,
    `巨龍預告噴火時，${FIRE_WARN} 秒內每人都要按 🛡 防禦，否則暈 ${STUN} 秒`,
    `個人分數 = 造成的傷害；打倒巨龍全員再 +${DEFEAT_BONUS}`,
  ],
  controller: { type: 'multi-button', buttons: BUTTONS, columns: 2 },
  scoring: { unit: '傷害' },
  create: (ctx) => new DragonRaid(ctx),
})
