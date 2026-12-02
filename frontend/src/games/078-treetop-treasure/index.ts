import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import {
  CROWN_LIFETIME,
  CROWN_VALUE,
  GOLD_VALUE,
  GROUND_Y,
  PLATFORMS,
  RUSH_TIME,
  TreetopTreasureLogic,
  WOOD_VALUE,
  type Climber,
  type Platform,
  type Treasure,
} from './logic'

interface FloatFx {
  x: number
  y: number
  text: string
  color: string
  at: number
  big: boolean
}

interface RingFx {
  x: number
  y: number
  color: string
  at: number
  maxR: number
}

interface PuffFx {
  x: number
  y: number
  at: number
  isDouble: boolean
}

const CANOPY_CLUSTERS: readonly { x: number; y: number; r: number; color: string }[] = [
  // 深綠底層樹冠
  { x: 460, y: 470, r: 230, color: '#2b7a3d' },
  { x: 960, y: 370, r: 290, color: '#2b7a3d' },
  { x: 1460, y: 470, r: 230, color: '#2b7a3d' },
  { x: 260, y: 610, r: 195, color: '#2b7a3d' },
  { x: 1660, y: 610, r: 195, color: '#2b7a3d' },
  // 中層草綠樹冠
  { x: 640, y: 360, r: 205, color: '#3ea34f' },
  { x: 1280, y: 360, r: 205, color: '#3ea34f' },
  { x: 960, y: 265, r: 215, color: '#3ea34f' },
  { x: 350, y: 520, r: 180, color: '#3ea34f' },
  { x: 1570, y: 520, r: 180, color: '#3ea34f' },
  { x: 960, y: 520, r: 245, color: '#3ea34f' },
  // 嫩綠高光樹冠
  { x: 760, y: 290, r: 135, color: '#63c75a' },
  { x: 1160, y: 290, r: 135, color: '#63c75a' },
  { x: 960, y: 220, r: 145, color: '#78d968' },
  { x: 490, y: 420, r: 125, color: '#63c75a' },
  { x: 1430, y: 420, r: 125, color: '#63c75a' },
]

const FLOWERS: readonly { x: number; y: number; color: string }[] = [
  { x: 140, y: 1034, color: '#ff6b9d' },
  { x: 290, y: 1052, color: '#ffd93d' },
  { x: 470, y: 1030, color: '#ffffff' },
  { x: 650, y: 1048, color: '#ff8fab' },
  { x: 820, y: 1036, color: '#ffe066' },
  { x: 1105, y: 1042, color: '#ffffff' },
  { x: 1290, y: 1032, color: '#ffd93d' },
  { x: 1480, y: 1050, color: '#ff6b9d' },
  { x: 1650, y: 1034, color: '#74c0fc' },
  { x: 1790, y: 1046, color: '#ffe066' },
]

class TreetopTreasure implements MiniGame {
  private logic!: TreetopTreasureLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  private ended = false

  private floats: FloatFx[] = []
  private rings: RingFx[] = []
  private puffs: PuffFx[] = []
  private rushBannerUntil = -1
  private crownBannerUntil = -1

  private dirty = new Set<string>()
  private lastSent = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new TreetopTreasureLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )
    this.c = this.ctx.createCanvas()
    this.render()
  }

  private prompt() {
    return this.logic.rush
      ? `✨ 樹冠尋寶狂潮！衝上高枝搶 🎁+${GOLD_VALUE} 與 👑+${CROWN_VALUE}！`
      : `左右移動並按「跳！」（支援二段跳）搶 📦+${WOOD_VALUE} 🎁+${GOLD_VALUE} 👑+${CROWN_VALUE}`
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({ prompt: this.prompt(), locked: false, score: '0 分' })
  }

  onPlayerInput(input: PlayerInput) {
    const id = input.playerId
    const d = input.inputData ?? {}
    if (input.inputType === 'axis') {
      this.logic.setStick(id, Number(d.x) || 0, Number(d.y) || 0, this.started && !this.ended)
      return
    }
    if (!this.started || this.ended) return
    if (input.inputType === 'press' && (d.id === 'a' || d.id === undefined)) {
      this.logic.requestJump(id)
    }
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started && !this.ended) {
      const ev = this.logic.step(dt, now)

      if (ev.rushStarted) {
        this.rushBannerUntil = now + 3.0
        this.ctx.audio.beep(660, 0.12, 'triangle', 0.18)
        this.ctx.after(0.14, () => this.ctx.audio.beep(880, 0.18, 'triangle', 0.2))
        this.ctx.sendToPlayers({ prompt: this.prompt() })
      }

      for (const j of ev.jumps) {
        this.puffs.push({ x: j.x, y: j.y, at: now, isDouble: j.isDouble })
        if (j.isDouble) {
          this.ctx.audio.whoosh()
        } else {
          this.ctx.audio.beep(480, 0.055, 'sine', 0.11)
        }
      }

      for (const cr of ev.crownsSpawned) {
        this.crownBannerUntil = now + 2.4
        this.ctx.audio.beep(988, 0.12, 'triangle', 0.17)
        this.ctx.after(0.12, () => this.ctx.audio.beep(1318, 0.18, 'sine', 0.18))
        this.rings.push({ x: cr.x, y: cr.y, color: '#ffd43b', at: now, maxR: 150 })
      }

      for (const col of ev.collects) {
        const hex = this.ctx.player(col.playerId)?.hex ?? '#ffd43b'
        if (col.treasure.kind === 'crown') {
          this.ctx.audio.success()
          this.floats.push({
            x: col.treasure.x,
            y: col.treasure.y - 20,
            text: `+${col.value} 👑`,
            color: '#ffe066',
            at: now,
            big: true,
          })
          this.rings.push({ x: col.treasure.x, y: col.treasure.y, color: '#ffc12e', at: now, maxR: 165 })
        } else if (col.treasure.kind === 'gold') {
          this.ctx.audio.beep(880, 0.08, 'triangle', 0.17)
          this.ctx.after(0.07, () => this.ctx.audio.beep(1174, 0.11, 'sine', 0.17))
          this.floats.push({
            x: col.treasure.x,
            y: col.treasure.y - 16,
            text: `+${col.value} 🎁`,
            color: '#ffd43b',
            at: now,
            big: true,
          })
          this.rings.push({ x: col.treasure.x, y: col.treasure.y, color: '#ffb703', at: now, maxR: 120 })
        } else {
          this.ctx.audio.beep(720 + (col.treasure.id % 5) * 45, 0.065, 'sine', 0.15)
          this.floats.push({
            x: col.treasure.x,
            y: col.treasure.y - 12,
            text: `+${col.value}`,
            color: hex,
            at: now,
            big: false,
          })
          this.rings.push({ x: col.treasure.x, y: col.treasure.y, color: '#f4a261', at: now, maxR: 86 })
        }
        this.dirty.add(col.playerId)
      }

      // 節流更新手機分數（≥ 300ms）
      for (const id of this.dirty) {
        if (now - (this.lastSent.get(id) ?? -1) < 0.3) continue
        this.dirty.delete(id)
        this.lastSent.set(id, now)
        const sc = this.logic.players.get(id)?.score ?? 0
        this.ctx.sendToPlayers({ score: `${sc} 分` }, [id])
      }

      // 清理過期特效
      this.floats = this.floats.filter((f) => now - f.at < 0.9)
      this.rings = this.rings.filter((r) => now - r.at < 0.55)
      this.puffs = this.puffs.filter((p) => now - p.at < 0.36)

      if (this.logic.isOver(now)) {
        this.ended = true
        this.ctx.end()
      }
    }
    this.render()
  }

  private render() {
    const { g } = this.c
    const remaining = Math.max(0, this.ctx.duration - this.now)

    // 1. 明亮藍天背景 + 陽光 + 飄雲 + 遠景森林
    this.drawSkyAndForest(g)

    // 2. 森林巨樹樹幹與蓬鬆樹冠
    this.drawGiantTree(g)

    // 3. 地面草坪與 4 層樹枝平台
    this.drawGround(g)
    for (const pl of PLATFORMS) {
      if (!pl.isGround) this.drawBranch(g, pl)
    }

    // 4. 跳躍氣環特效
    for (const pf of this.puffs) {
      const age = (this.now - pf.at) / 0.36
      if (age >= 1) continue
      g.save()
      g.globalAlpha = (1 - age) * (pf.isDouble ? 0.9 : 0.65)
      g.beginPath()
      g.ellipse(pf.x, pf.y, (pf.isDouble ? 24 : 16) + age * (pf.isDouble ? 42 : 24), 8 + age * 8, 0, 0, Math.PI * 2)
      g.strokeStyle = pf.isDouble ? '#ffffff' : '#d8f3dc'
      g.lineWidth = pf.isDouble ? 5 : 3
      g.stroke()
      if (pf.isDouble) {
        // 二段跳飛散小綠葉
        for (let k = -1; k <= 1; k += 2) {
          g.beginPath()
          g.ellipse(pf.x + k * (18 + age * 38), pf.y + age * 14, 7, 4, k * 0.5 + age * 2, 0, Math.PI * 2)
          g.fillStyle = '#95e06c'
          g.fill()
        }
      }
      g.restore()
    }

    // 5. 光環擴散特效
    for (const ring of this.rings) {
      const age = (this.now - ring.at) / 0.55
      if (age >= 1) continue
      g.save()
      g.globalAlpha = 1 - age
      g.beginPath()
      g.arc(ring.x, ring.y, 20 + age * ring.maxR, 0, Math.PI * 2)
      g.strokeStyle = ring.color
      g.lineWidth = Math.max(2, 10 * (1 - age))
      g.stroke()
      g.restore()
    }

    // 6. 寶箱與樹冠王冠
    for (const tr of this.logic.treasures) {
      this.drawTreasure(g, tr)
    }

    // 7. 玩家角色
    for (const p of this.ctx.players) {
      const c = this.logic.players.get(p.id)
      if (c) this.drawClimber(g, p, c)
    }

    // 8. 飄浮得分文字
    for (const f of this.floats) {
      const age = (this.now - f.at) / 0.9
      const y = f.y - age * 70
      g.save()
      g.globalAlpha = Math.max(0, 1 - age * age)
      const size = f.big ? 44 : 34
      g.font = `900 ${size}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.lineWidth = 7
      g.strokeStyle = 'rgba(32, 22, 6, 0.85)'
      g.strokeText(f.text, f.x, y)
      g.fillStyle = f.color
      g.fillText(f.text, f.x, y)
      g.restore()
    }

    // 9. 頂部計分板 + 倒數條
    this.drawScoreboard(g)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 10. 王冠降臨 / 狂潮提示
    if (this.logic.rush) {
      const pulse = 0.5 + 0.5 * Math.sin(this.now * 10)
      draw.roundRect(g, 770, 76, 380, 32, 16, `rgba(245, 158, 11, ${0.86 + pulse * 0.14})`, '#fef08a', 3)
      draw.text(g, '✨ 樹冠尋寶狂潮！寶箱王冠加倍熱鬧！', 960, 93, 19, '#ffffff', 'center', 900)
    } else if (this.now < this.crownBannerUntil) {
      const remain = this.crownBannerUntil - this.now
      const alpha = remain < 0.5 ? remain / 0.5 : 1
      g.save()
      g.globalAlpha = alpha
      draw.roundRect(g, 760, 76, 400, 34, 17, 'rgba(217, 119, 6, 0.92)', '#fef08a', 3)
      draw.text(g, `👑 閃耀樹冠王冠現身樹頂！+${CROWN_VALUE} 分`, 960, 94, 20, '#ffffff', 'center', 900)
      g.restore()
    }

    if (this.now < this.rushBannerUntil) {
      const remain = this.rushBannerUntil - this.now
      const alpha = remain < 0.6 ? remain / 0.6 : 1
      g.save()
      g.globalAlpha = alpha
      draw.roundRect(g, 560, 440, 800, 130, 32, 'rgba(217, 119, 6, 0.94)', '#fef08a', 6)
      draw.text(g, `✨ 最後 ${RUSH_TIME} 秒！樹冠尋寶狂潮！ ✨`, 960, 488, 46, '#ffffff', 'center', 900)
      draw.text(g, '金寶箱與樹冠王冠加速現身，快跳上樹頂！', 960, 538, 28, '#fef9c3', 'center', 700)
      g.restore()
    }
  }

  private drawSkyAndForest(g: CanvasRenderingContext2D) {
    // 晴朗漸層天空
    const grad = g.createLinearGradient(0, 0, 0, draw.H)
    grad.addColorStop(0, '#5cc8ff')
    grad.addColorStop(0.55, '#b8ecff')
    grad.addColorStop(1, '#dcf7cf')
    g.fillStyle = grad
    g.fillRect(0, 0, draw.W, draw.H)

    // 柔和斜射陽光束
    g.save()
    g.fillStyle = 'rgba(255, 250, 205, 0.16)'
    for (let i = 0; i < 4; i++) {
      const bx = 220 + i * 440
      g.beginPath()
      g.moveTo(bx, 0)
      g.lineTo(bx + 150, 0)
      g.lineTo(bx - 120, GROUND_Y)
      g.lineTo(bx - 270, GROUND_Y)
      g.closePath()
      g.fill()
    }
    g.restore()

    // 飄浮白雲
    const clouds = [
      { baseX: 180, y: 170, s: 1.0, spd: 12 },
      { baseX: 720, y: 150, s: 0.85, spd: 9 },
      { baseX: 1420, y: 185, s: 1.1, spd: 14 },
      { baseX: 1780, y: 260, s: 0.78, spd: 10 },
    ]
    g.fillStyle = 'rgba(255, 255, 255, 0.78)'
    for (const cl of clouds) {
      const x = ((cl.baseX + this.now * cl.spd) % (draw.W + 300)) - 150
      const y = cl.y
      const s = cl.s
      g.beginPath()
      g.arc(x, y, 36 * s, 0, Math.PI * 2)
      g.arc(x + 34 * s, y - 12 * s, 42 * s, 0, Math.PI * 2)
      g.arc(x + 74 * s, y - 4 * s, 34 * s, 0, Math.PI * 2)
      g.arc(x + 36 * s, y + 10 * s, 34 * s, 0, Math.PI * 2)
      g.fill()
    }

    // 遠景森林山丘
    g.fillStyle = '#9be08c'
    g.beginPath()
    g.moveTo(0, GROUND_Y)
    g.quadraticCurveTo(320, 790, 680, 910)
    g.quadraticCurveTo(1060, 800, 1440, 900)
    g.quadraticCurveTo(1720, 810, draw.W, 890)
    g.lineTo(draw.W, GROUND_Y)
    g.closePath()
    g.fill()

    g.fillStyle = '#7acc6e'
    g.beginPath()
    g.moveTo(0, GROUND_Y)
    g.quadraticCurveTo(220, 875, 520, 945)
    g.quadraticCurveTo(960, 860, 1380, 945)
    g.quadraticCurveTo(1680, 870, draw.W, 935)
    g.lineTo(draw.W, GROUND_Y)
    g.closePath()
    g.fill()
  }

  private drawGiantTree(g: CanvasRenderingContext2D) {
    // 蓬鬆樹冠背景層
    for (const c of CANOPY_CLUSTERS) {
      const sway = Math.sin(this.now * 1.4 + c.x * 0.01) * 4
      g.beginPath()
      g.arc(c.x + sway, c.y, c.r, 0, Math.PI * 2)
      g.fillStyle = c.color
      g.fill()
    }

    // 中央巨樹主幹（含樹根延伸）
    const trunkGrad = g.createLinearGradient(830, 0, 1090, 0)
    trunkGrad.addColorStop(0, '#6d4324')
    trunkGrad.addColorStop(0.42, '#8d5a34')
    trunkGrad.addColorStop(0.75, '#7a4b29')
    trunkGrad.addColorStop(1, '#5c361c')

    g.fillStyle = trunkGrad
    g.beginPath()
    g.moveTo(855, 325)
    g.quadraticCurveTo(860, 660, 775, GROUND_Y + 6)
    g.lineTo(1145, GROUND_Y + 6)
    g.quadraticCurveTo(1060, 660, 1065, 325)
    g.closePath()
    g.fill()

    // 主幹垂直木紋
    g.strokeStyle = 'rgba(66, 36, 15, 0.35)'
    g.lineWidth = 6
    g.lineCap = 'round'
    const grains = [
      [900, 420, 882, 920],
      [955, 360, 955, 960],
      [1012, 430, 1030, 910],
    ]
    for (const [x1, y1, x2, y2] of grains) {
      g.beginPath()
      g.moveTo(x1, y1)
      g.quadraticCurveTo((x1 + x2) / 2, (y1 + y2) / 2, x2, y2)
      g.stroke()
    }

    // 連接主幹到左右樹枝的裝飾大斜枝
    g.strokeStyle = '#7a4b29'
    g.lineCap = 'round'
    const limbs: [number, number, number, number, number][] = [
      [885, 895, 380, 855, 28],
      [1035, 895, 1540, 855, 28],
      [890, 735, 580, 695, 24],
      [1030, 735, 1340, 695, 24],
      [895, 575, 420, 535, 22],
      [1025, 575, 1500, 535, 22],
      [905, 425, 510, 385, 18],
      [1015, 425, 1410, 385, 18],
    ]
    for (const [x1, y1, x2, y2, w] of limbs) {
      g.lineWidth = w
      g.beginPath()
      g.moveTo(x1, y1)
      g.quadraticCurveTo((x1 + x2) / 2, y1 - 8, x2, y2)
      g.stroke()
    }

    // 樹幹上的可愛樹洞
    g.beginPath()
    g.ellipse(955, 765, 26, 36, 0, 0, Math.PI * 2)
    g.fillStyle = '#3d2210'
    g.fill()
    g.lineWidth = 5
    g.strokeStyle = '#5c361c'
    g.stroke()
  }

  private drawGround(g: CanvasRenderingContext2D) {
    // 泥土底層
    g.fillStyle = '#52a648'
    g.fillRect(0, GROUND_Y, draw.W, draw.H - GROUND_Y)

    // 頂部亮草坪條
    g.fillStyle = '#70d459'
    g.fillRect(0, GROUND_Y - 4, draw.W, 20)

    // 草坪邊線高光
    g.strokeStyle = '#a3ef7c'
    g.lineWidth = 4
    g.beginPath()
    g.moveTo(0, GROUND_Y - 2)
    g.lineTo(draw.W, GROUND_Y - 2)
    g.stroke()

    // 可愛小花點綴
    for (const fl of FLOWERS) {
      g.beginPath()
      g.arc(fl.x, fl.y, 7, 0, Math.PI * 2)
      g.fillStyle = fl.color
      g.fill()
      g.beginPath()
      g.arc(fl.x, fl.y, 3, 0, Math.PI * 2)
      g.fillStyle = '#ffb703'
      g.fill()
    }
  }

  private drawBranch(g: CanvasRenderingContext2D, pl: Platform) {
    const h = pl.isCrownPerch ? 26 : 24
    const r = 12

    // 樹枝下方柔和陰影
    draw.roundRect(g, pl.x + 4, pl.y + 6, pl.w, h, r, 'rgba(20, 48, 22, 0.25)')

    // 木質樹枝本體
    const fill = pl.isCrownPerch ? '#b97a2b' : '#9c6234'
    const stroke = pl.isCrownPerch ? '#ffe066' : '#5e3619'
    draw.roundRect(g, pl.x, pl.y, pl.w, h, r, fill, stroke, pl.isCrownPerch ? 4 : 3.5)

    // 頂部青苔 / 金藤踩踏面（高對比度，讓玩家一眼辨識可站立的平面）
    draw.roundRect(
      g,
      pl.x + 6,
      pl.y - 2,
      pl.w - 12,
      10,
      5,
      pl.isCrownPerch ? '#ffd43b' : '#7ae05a',
    )

    // 兩端小嫩葉
    g.fillStyle = pl.isCrownPerch ? '#ffe066' : '#52c44c'
    g.beginPath()
    g.ellipse(pl.x + 12, pl.y + 12, 10, 5, -0.45, 0, Math.PI * 2)
    g.fill()
    g.beginPath()
    g.ellipse(pl.x + pl.w - 12, pl.y + 12, 10, 5, 0.45, 0, Math.PI * 2)
    g.fill()

    if (pl.isCrownPerch) {
      // 樹冠王座台微光標記
      const pulse = 0.45 + 0.35 * Math.sin(this.now * 5)
      g.save()
      g.globalAlpha = pulse
      draw.text(g, '✦ 樹冠頂端 ✦', pl.x + pl.w / 2, pl.y + h + 16, 16, '#fff3b0', 'center', 800)
      g.restore()
    }
  }

  private drawTreasure(g: CanvasRenderingContext2D, tr: Treasure) {
    const age = this.now - tr.spawnedAt
    const popScale = age < 0.22 ? 0.4 + 0.6 * Math.sin((age / 0.22) * (Math.PI / 2)) : 1
    const bob =
      tr.kind === 'crown'
        ? Math.sin(this.now * 5.2) * 7
        : tr.kind === 'gold'
          ? Math.sin(this.now * 4.5 + tr.id) * 4
          : Math.sin(this.now * 3.4 + tr.id) * 2

    let alpha = 1
    if (tr.expiresAt !== null) {
      const left = tr.expiresAt - this.now
      if (left < 2.4 && Math.floor(this.now * 10) % 2 === 0) {
        alpha = 0.48
      }
    }

    g.save()
    g.globalAlpha = alpha
    g.translate(tr.x, tr.y + bob)
    g.scale(popScale, popScale)

    if (tr.kind === 'crown') {
      // 旋轉光芒射線
      g.save()
      g.rotate(this.now * 1.4)
      g.fillStyle = 'rgba(255, 224, 102, 0.34)'
      for (let k = 0; k < 8; k++) {
        g.rotate(Math.PI / 4)
        g.beginPath()
        g.moveTo(0, 0)
        g.lineTo(-9, -tr.r * 1.9)
        g.lineTo(9, -tr.r * 1.9)
        g.closePath()
        g.fill()
      }
      g.restore()

      // 倒數光環
      if (tr.expiresAt !== null) {
        const ratio = Math.max(0, Math.min(1, (tr.expiresAt - this.now) / CROWN_LIFETIME))
        g.beginPath()
        g.arc(0, 0, tr.r + 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio)
        g.strokeStyle = '#ff9f1c'
        g.lineWidth = 6
        g.stroke()
      }

      // 王冠底座圓
      g.beginPath()
      g.arc(0, 0, tr.r, 0, Math.PI * 2)
      g.fillStyle = '#fff3b0'
      g.fill()
      g.lineWidth = 5
      g.strokeStyle = '#ffb703'
      g.stroke()

      g.font = '42px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText('👑', 0, 2)

      draw.roundRect(g, 12, -tr.r - 12, 52, 24, 12, '#e63946', '#ffffff', 2)
      draw.text(g, `+${CROWN_VALUE}`, 38, -tr.r, 16, '#ffffff', 'center', 900)
    } else if (tr.kind === 'gold') {
      // 金寶箱光暈
      const glow = 1 + Math.sin(this.now * 6 + tr.id) * 0.1
      g.beginPath()
      g.arc(0, 0, tr.r * 1.38 * glow, 0, Math.PI * 2)
      g.fillStyle = 'rgba(255, 209, 102, 0.34)'
      g.fill()

      g.beginPath()
      g.arc(0, 0, tr.r, 0, Math.PI * 2)
      g.fillStyle = '#ffd166'
      g.fill()
      g.lineWidth = 4.5
      g.strokeStyle = '#fff9db'
      g.stroke()

      g.font = '34px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText('🎁', 0, 2)

      draw.roundRect(g, 10, -tr.r - 10, 48, 22, 11, '#f77f00', '#ffffff', 2)
      draw.text(g, `+${GOLD_VALUE}`, 34, -tr.r + 1, 15, '#ffffff', 'center', 900)
    } else {
      // 木寶箱
      g.beginPath()
      g.arc(0, 0, tr.r, 0, Math.PI * 2)
      g.fillStyle = '#e6b88a'
      g.fill()
      g.lineWidth = 4
      g.strokeStyle = '#fff3e0'
      g.stroke()

      g.font = '30px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText('📦', 0, 2)

      draw.roundRect(g, 8, -tr.r - 8, 44, 20, 10, '#8d5524', '#ffffff', 2)
      draw.text(g, `+${WOOD_VALUE}`, 30, -tr.r + 2, 14, '#ffffff', 'center', 900)
    }

    g.restore()
  }

  private drawClimber(g: CanvasRenderingContext2D, p: GameContext['players'][number], c: Climber) {
    const collectAge = this.now - c.lastCollectAt
    const jumpAge = this.now - c.lastJumpAt
    const bounce = collectAge < 0.2 ? 1 + Math.sin((collectAge / 0.2) * Math.PI) * 0.2 : 1
    const stretch = jumpAge < 0.16 ? 1 + Math.sin((jumpAge / 0.16) * Math.PI) * 0.12 : 1

    // 腳下陰影（站立時較清楚）
    if (c.grounded) {
      g.beginPath()
      g.ellipse(c.x, c.y + c.r, c.r * 0.85, 7, 0, 0, Math.PI * 2)
      g.fillStyle = 'rgba(20, 42, 18, 0.28)'
      g.fill()
    }

    // 空中若還有二段跳機會，在角色外圈畫淡白光環提示
    if (!c.grounded && c.jumpsLeft > 0) {
      g.beginPath()
      g.arc(c.x, c.y, c.r + 7, 0, Math.PI * 2)
      g.strokeStyle = 'rgba(255, 255, 255, 0.78)'
      g.lineWidth = 3.5
      g.setLineDash([7, 5])
      g.stroke()
      g.setLineDash([])
    }

    // 頭像（帶輕微跳躍伸展）
    g.save()
    g.translate(c.x, c.y)
    g.scale(bounce / Math.sqrt(stretch), bounce * stretch)
    draw.avatar(g, p, 0, 0, c.r)
    g.restore()

    // 底部小名牌
    const labelW = Math.min(108, Math.max(58, p.name.length * 15 + 18))
    draw.roundRect(g, c.x - labelW / 2, c.y + c.r + 6, labelW, 22, 11, 'rgba(25, 45, 22, 0.78)')
    draw.text(g, p.name.slice(0, 6), c.x, c.y + c.r + 17, 15, '#ffffff', 'center', 700)
  }

  private drawScoreboard(g: CanvasRenderingContext2D) {
    const players = this.ctx.players
    const n = players.length
    let maxScore = 0
    for (const p of players) {
      const sc = this.logic.players.get(p.id)?.score ?? 0
      if (sc > maxScore) maxScore = sc
    }

    const leftCount = Math.ceil(n / 2)
    const rightCount = n - leftCount

    const drawSide = (list: typeof players, startX: number, totalW: number) => {
      if (list.length === 0) return
      const gap = 10
      const cardW = Math.min(185, (totalW - gap * (list.length - 1)) / list.length)
      list.forEach((p, idx) => {
        const sc = this.logic.players.get(p.id)?.score ?? 0
        const isLeader = maxScore > 0 && sc === maxScore
        const cx = startX + idx * (cardW + gap)
        const cy = 16
        const ch = 60
        draw.roundRect(
          g,
          cx,
          cy,
          cardW,
          ch,
          16,
          'rgba(255,255,255,0.94)',
          isLeader ? '#ffc12e' : p.hex,
          isLeader ? 5 : 4,
        )
        draw.avatar(g, p, cx + 25, cy + ch / 2, 19)
        const nameSize = cardW < 150 ? 15 : 17
        draw.text(g, p.name.slice(0, cardW < 150 ? 4 : 5), cx + 50, cy + 19, nameSize, '#203a18', 'left', 700)
        draw.text(g, `${sc} 分`, cx + 50, cy + 42, 21, p.hex, 'left', 900)
        if (isLeader) {
          draw.text(g, '👑', cx + cardW - 18, cy + 18, 19)
        }
      })
    }

    drawSide(players.slice(0, leftCount), 24, 616)
    drawSide(players.slice(leftCount, leftCount + rightCount), 1280, 616)
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.onDisconnected(playerId)
  }

  onPlayerReconnected(playerId: string) {
    const sc = this.logic.players.get(playerId)?.score ?? 0
    this.ctx.sendToPlayers({ prompt: this.prompt(), locked: false, score: `${sc} 分` }, [playerId])
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return {
      scores: this.logic.scores(),
      details: this.logic.details(),
    }
  }

  destroy() {}
}

export default defineGame({
  gameId: '078-treetop-treasure',
  thumbnail: '🌳',
  instructions: [
    '用搖桿左右移動，按「跳！」（或上推搖桿）在 4 層巨樹樹枝間跳躍攀爬，支援二段跳！',
    `碰到寶箱即開啟得分：木寶箱 📦 +${WOOD_VALUE}、金寶箱 🎁 +${GOLD_VALUE}、樹頂王冠 👑 +${CROWN_VALUE}`,
    '50 秒內開啟寶箱累積最高分者獲勝！',
  ],
  controller: { type: 'joystick', actionButton: '跳！' },
  scoring: { unit: '分' },
  create: (ctx) => new TreetopTreasure(ctx),
})
