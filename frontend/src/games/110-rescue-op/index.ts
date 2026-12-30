import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import {
  ARENA,
  DROP_ZONES,
  HIGHLAND,
  PICKUP_RADIUS,
  RescueOpLogic,
  SCORE_ANIMAL,
  SCORE_SUPPLY,
  TEAM_BONUS,
  type RescueEvent,
  type Rescuer,
} from './logic'
import { RescueScene } from './scene3d'

interface FloatText {
  x: number
  y: number
  text: string
  color: string
  at: number
}

interface Splash {
  x: number
  y: number
  at: number
}

interface HouseDecor {
  x: number
  y: number
  w: number
  h: number
  roof: string
}

const HOUSES: readonly HouseDecor[] = [
  { x: 110, y: 165, w: 86, h: 66, roof: '#ef5350' },
  { x: 1710, y: 170, w: 92, h: 68, roof: '#42a5f5' },
  { x: 115, y: 880, w: 90, h: 66, roof: '#ffa726' },
  { x: 1705, y: 875, w: 94, h: 68, roof: '#ab47bc' },
  { x: 405, y: 145, w: 80, h: 60, roof: '#ff7043' },
  { x: 1430, y: 148, w: 80, h: 60, roof: '#26a69a' },
  { x: 410, y: 895, w: 82, h: 62, roof: '#ec407a' },
  { x: 1425, y: 890, w: 84, h: 62, roof: '#5c6bc0' },
]

const TREES: readonly { x: number; y: number; r: number }[] = [
  { x: 255, y: 310, r: 24 },
  { x: 215, y: 650, r: 26 },
  { x: 1645, y: 340, r: 25 },
  { x: 1675, y: 665, r: 24 },
  { x: 645, y: 765, r: 22 },
  { x: 1275, y: 765, r: 22 },
  { x: 655, y: 205, r: 20 },
  { x: 1265, y: 205, r: 20 },
]

class RescueOpGame implements MiniGame {
  private logic!: RescueOpLogic
  private c!: Canvas2D
  private scene?: RescueScene
  private now = 0
  private started = false
  private floats: FloatText[] = []
  private splashes: Splash[] = []
  private banner = { text: '', color: '#ffd43b', at: -9 }
  private lastSent = new Map<string, number>()
  private dirty = new Set<string>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new RescueOpLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
      this.ctx.options?.goalPerPlayer,
    )
    this.scene=new RescueScene(this.ctx,HOUSES,TREES,this.logic)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents='none'
    if(this.scene.engine.renderer)this.scene.update(0,0,this.logic)
    this.render()
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({
      prompt: '搖桿移動，靠近動物/補給箱按「搬運」送回高地！',
      locked: false,
      score: '0 分',
    })
    this.banner = { text: '🚁 洪水來襲！快把小動物與補給箱送回高地！', color: '#ffd43b', at: this.now }
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.logic.over) return
    const d = input.inputData ?? {}
    if (input.inputType === 'axis') {
      this.logic.setStick(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
    } else if (input.inputType === 'press' && d.id === 'a') {
      const evs = this.logic.pressAction(input.playerId)
      this.handleEvents(evs)
    }
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started && !this.logic.over) {
      const evs = this.logic.step(Math.min(0.05, Math.max(0, dt)), now)
      this.handleEvents(evs)
      this.syncStatus()
    }
    if (this.started && this.logic.isOver(now)) {
      this.ctx.end()
    }
    if (this.scene?.engine.renderer) {
      this.scene.update(dt, now, this.logic)
      const { dataset } = this.scene.engine.canvas
      dataset.previewStage = this.logic.over ? 'transition'
        : this.logic.floodZones.some(zone => zone.phase !== 'dry') ? '2' : '1'
      if (this.ctx.stage.closest('[data-media-capture]')) {
        dataset.previewRescue = JSON.stringify({
          players: this.logic.players.map(({ x, y, carryingId }) => ({
            x, y, carrying: carryingId === null ? null : this.logic.item(carryingId)?.kind,
          })),
          items: this.logic.items.filter(item => item.state === 'ground').map(({ id, x, y }) => ({ id, x, y })),
        })
      }
    }
    this.render()
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    const ev = this.logic.disconnect(playerId)
    if (ev) this.handleEvents([ev])
  }

  getResult() {
    return this.logic.getResult()
  }

  destroy(){this.scene?.dispose()}

  private handleEvents(events: RescueEvent[]) {
    for (const e of events) {
      if (e.type === 'pickup') {
        this.ctx.audio.beep(520, 0.08, 'triangle', 0.16)
        this.floats.push({ x: e.x, y: e.y - 36, text: `扛起 ${e.emoji}`, color: '#fff', at: this.now })
        this.dirty.add(e.playerId)
      } else if (e.type === 'drop') {
        this.ctx.audio.beep(320, 0.07, 'sine', 0.12)
        this.dirty.add(e.playerId)
      } else if (e.type === 'deliver') {
        this.ctx.audio.success()
        this.floats.push({
          x: e.x,
          y: e.y - 44,
          text: `+${e.points} ${e.emoji}`,
          color: e.kind === 'animal' ? '#ffe066' : '#69db7c',
          at: this.now,
        })
        this.dirty.add(e.playerId)
      } else if (e.type === 'washed') {
        this.ctx.audio.fail()
        this.splashes.push({ x: e.x, y: e.y, at: this.now })
        this.floats.push({
          x: e.x,
          y: e.y - 40,
          text: e.droppedItemId !== null ? '🌊 被沖走！物品掉落' : '🌊 水太深！退回高地',
          color: '#74c0fc',
          at: this.now,
        })
        this.sendPlayerStatus(e.playerId, true)
      } else if (e.type === 'floodWarn') {
        this.ctx.audio.tick()
        this.banner = { text: `⚠️ ${e.label}即將漲潮！快撤離！`, color: '#74c0fc', at: this.now }
      } else if (e.type === 'floodStart') {
        this.ctx.audio.whoosh()
        this.banner = { text: `🌊 ${e.label}已淹沒！注意水流！`, color: '#4dabf7', at: this.now }
      } else if (e.type === 'teamBonus') {
        this.ctx.audio.beep(880, 0.14, 'triangle', 0.25)
        this.ctx.after(0.14, () => this.ctx.audio.beep(1175, 0.22, 'triangle', 0.25))
        this.banner = { text: `🎉 全隊目標達成！全員合作獎勵 +${e.bonus} 分！`, color: '#ffd43b', at: this.now }
        for (const p of this.logic.players) {
          this.sendPlayerStatus(p.id, true)
        }
      } else if (e.type === 'allCleared') {
        this.ctx.audio.success()
        this.banner = { text: '🏆 全數救援成功！完美撤離！', color: '#69db7c', at: this.now }
      }
    }
  }

  private syncStatus() {
    for (const id of [...this.dirty]) {
      const last = this.lastSent.get(id) ?? -9
      if (this.now - last < 0.3) continue
      this.dirty.delete(id)
      this.sendPlayerStatus(id, false)
    }
  }

  private sendPlayerStatus(id: string, force: boolean) {
    if (!force) {
      const last = this.lastSent.get(id) ?? -9
      if (this.now - last < 0.3) return
    }
    const p = this.logic.player(id)
    if (!p) return
    this.lastSent.set(id, this.now)
    this.dirty.delete(id)

    let prompt = '靠近動物(🐶🐱🐰🦊)或補給箱(📦)按「搬運」'
    if (p.carryingId !== null) {
      const it = this.logic.item(p.carryingId)
      if (it?.kind === 'animal') prompt = `正搬運 ${it.emoji} → 快送往 🚁 直升機坪！`
      else if (it?.kind === 'supply') prompt = `正搬運 ${it.emoji} → 快送往 ⛺ 物資避難所！`
    } else if (this.logic.bonusAwarded) {
      prompt = `⭐ 團隊已達標(+${TEAM_BONUS})！繼續搶救衝更高分！`
    }

    this.ctx.sendToPlayers(
      {
        prompt,
        score: `${p.score} 分　🐾${p.animalsRescued} 📦${p.suppliesRescued}`,
      },
      [id],
    )
  }

  private render() {
    const { g } = this.c
    // 頂部天空與背景
    const active3d=!!this.scene?.engine.renderer
    if(active3d)g.clearRect(0,0,this.c.width,this.c.height)
    else {
    draw.clear(g, '#1b4965', '#123347')

    // 小鎮基底（低窪外圍）
    draw.roundRect(g, ARENA.left, ARENA.top, ARENA.right - ARENA.left, ARENA.bottom - ARENA.top, 28, '#a8d98b', '#52796f', 6)

    this.renderTownDetails(g)
    }
    this.renderHighland(g)
    this.renderDropZones(g)
    this.renderFloodZones(g)
    this.renderItems(g)
    this.renderGuideArrows(g)
    this.renderPlayers(g)
    this.renderEffects(g)
    this.renderHud(g)
    this.renderBanner(g)
  }

  private renderTownDetails(g: CanvasRenderingContext2D) {
    // 環鎮小路與十字道路
    g.save()
    g.fillStyle = '#e6dec8'
    // 橫向主道
    g.fillRect(ARENA.left + 8, 465, ARENA.right - ARENA.left - 16, 56)
    // 縱向主道
    g.fillRect(932, ARENA.top + 8, 56, ARENA.bottom - ARENA.top - 16)
    // 白色虛線
    g.strokeStyle = 'rgba(255,255,255,0.65)'
    g.lineWidth = 4
    g.setLineDash([22, 18])
    g.beginPath()
    g.moveTo(ARENA.left + 20, 493)
    g.lineTo(ARENA.right - 20, 493)
    g.moveTo(960, ARENA.top + 20)
    g.lineTo(960, ARENA.bottom - 20)
    g.stroke()
    g.restore()

    // 彩色小鎮屋頂（純裝飾）
    for (const h of HOUSES) {
      draw.roundRect(g, h.x + 6, h.y + 8, h.w, h.h, 10, 'rgba(0,0,0,0.14)')
      draw.roundRect(g, h.x, h.y, h.w, h.h, 10, h.roof, 'rgba(255,255,255,0.6)', 3)
      // 屋脊線
      g.strokeStyle = 'rgba(255,255,255,0.45)'
      g.lineWidth = 3
      g.beginPath()
      g.moveTo(h.x + 12, h.y + h.h / 2)
      g.lineTo(h.x + h.w - 12, h.y + h.h / 2)
      g.stroke()
    }

    // 小樹叢
    for (const t of TREES) {
      g.beginPath()
      g.arc(t.x + 4, t.y + 5, t.r, 0, Math.PI * 2)
      g.fillStyle = 'rgba(0,0,0,0.14)'
      g.fill()
      g.beginPath()
      g.arc(t.x, t.y, t.r, 0, Math.PI * 2)
      g.fillStyle = '#40916c'
      g.fill()
      g.beginPath()
      g.arc(t.x - 5, t.y - 5, t.r * 0.55, 0, Math.PI * 2)
      g.fillStyle = '#52b788'
      g.fill()
    }
  }

  private renderHighland(g: CanvasRenderingContext2D) {
    if (!this.scene?.engine.renderer) {
      draw.roundRect(g, HIGHLAND.x - 10, HIGHLAND.y - 6, HIGHLAND.w + 20, HIGHLAND.h + 24, 42, '#5c7c47')
      draw.roundRect(g, HIGHLAND.x, HIGHLAND.y, HIGHLAND.w, HIGHLAND.h, 36, '#74c668', '#d8f3dc', 5)
      draw.text(g, '▲ 高地安全撤離區 ▲', HIGHLAND.x + HIGHLAND.w / 2, HIGHLAND.y + 30, 22, 'rgba(255,255,255,0.88)', 'center', 800)
    } else {
      const pt = this.scene.projectLogic(HIGHLAND.x + HIGHLAND.w / 2, HIGHLAND.y + 24, 1.0)
      draw.roundRect(g, pt.x - 125, pt.y - 18, 250, 36, 14, 'rgba(20,40,25,0.72)')
      draw.text(g, '▲ 高地安全撤離區 ▲', pt.x, pt.y, 20, '#ffffff', 'center', 800)
    }
  }

  private renderDropZones(g: CanvasRenderingContext2D) {
    const anyAnimalCarried = this.logic.players.some((p) => {
      if (p.carryingId === null) return false
      return this.logic.item(p.carryingId)?.kind === 'animal'
    })
    const anySupplyCarried = this.logic.players.some((p) => {
      if (p.carryingId === null) return false
      return this.logic.item(p.carryingId)?.kind === 'supply'
    })

    for (const z of DROP_ZONES) {
      if (this.scene?.engine.renderer) {
        const pt = this.scene.projectLogic(z.x, z.y, 2.3)
        draw.roundRect(g, pt.x - 86, pt.y - 18, 172, 36, 14, 'rgba(20,30,45,0.82)')
        draw.text(
          g,
          z.id === 'helipad' ? `🚁 小動物 +${SCORE_ANIMAL}` : `⛺ 補給箱 +${SCORE_SUPPLY}`,
          pt.x,
          pt.y,
          20,
          z.id === 'helipad' ? '#ffe066' : '#8ce99a',
        )
        continue
      }
      const highlight = (z.accepts === 'animal' && anyAnimalCarried) || (z.accepts === 'supply' && anySupplyCarried)
      const pulse = highlight ? 1 + Math.sin(this.now * 7) * 0.06 : 1

      g.save()
      // 脈衝外環
      if (highlight) {
        g.beginPath()
        g.arc(z.x, z.y, (z.r + 12) * pulse, 0, Math.PI * 2)
        g.strokeStyle = z.accepts === 'animal' ? 'rgba(255, 224, 102, 0.85)' : 'rgba(105, 219, 124, 0.85)'
        g.lineWidth = 8
        g.stroke()
      }

      if (z.id === 'helipad') {
        if(!this.scene?.engine.renderer){
        // 直升機停機坪
        g.beginPath()
        g.arc(z.x, z.y, z.r, 0, Math.PI * 2)
        g.fillStyle = '#495057'
        g.fill()
        g.lineWidth = 7
        g.strokeStyle = '#ffd43b'
        g.stroke()

        // 內圈虛線
        g.beginPath()
        g.arc(z.x, z.y, z.r - 14, 0, Math.PI * 2)
        g.setLineDash([14, 10])
        g.lineWidth = 4
        g.strokeStyle = 'rgba(255,255,255,0.65)'
        g.stroke()
        g.setLineDash([])

        // 大 H 字樣
        draw.text(g, 'H', z.x, z.y + 2, 74, 'rgba(255,212,59,0.38)', 'center', 900)

        // 旋轉螺旋槳陰影線
        g.save()
        g.translate(z.x, z.y - 6)
        g.rotate(this.now * 6)
        g.strokeStyle = 'rgba(255,255,255,0.35)'
        g.lineWidth = 6
        g.beginPath()
        g.moveTo(-48, 0)
        g.lineTo(48, 0)
        g.moveTo(0, -48)
        g.lineTo(0, 48)
        g.stroke()
        g.restore()

        draw.text(g, '🚁', z.x, z.y - 6, 48)
        }
        draw.roundRect(g, z.x - 86, z.y + z.r + 6, 172, 34, 14, 'rgba(20,30,45,0.78)')
        draw.text(g, `小動物 +${SCORE_ANIMAL}`, z.x, z.y + z.r + 24, 20, '#ffe066')
      } else {
        if(!this.scene?.engine.renderer){
        // 物資避難所
        g.beginPath()
        g.arc(z.x, z.y, z.r, 0, Math.PI * 2)
        g.fillStyle = '#d97706'
        g.fill()
        g.lineWidth = 7
        g.strokeStyle = '#fef08a'
        g.stroke()

        g.beginPath()
        g.arc(z.x, z.y, z.r - 14, 0, Math.PI * 2)
        g.setLineDash([12, 10])
        g.lineWidth = 4
        g.strokeStyle = 'rgba(255,255,255,0.65)'
        g.stroke()
        g.setLineDash([])

        draw.text(g, '⛺', z.x, z.y - 6, 52)
        }
        draw.roundRect(g, z.x - 86, z.y + z.r + 6, 172, 34, 14, 'rgba(20,30,45,0.78)')
        draw.text(g, `補給箱 +${SCORE_SUPPLY}`, z.x, z.y + z.r + 24, 20, '#8ce99a')
      }
      g.restore()
    }
  }

  private renderFloodZones(g: CanvasRenderingContext2D) {
    if (this.scene?.engine.renderer) {
      for (const z of this.logic.floodZones) {
        if (z.phase !== 'warning') continue
        const leftSec = Math.max(1, Math.ceil(z.floodAt - this.now))
        const pt = this.scene.projectLogic(z.x + z.w / 2, z.y + z.h / 2, 1.0)
        draw.roundRect(g, pt.x - 138, pt.y - 26, 276, 52, 16, 'rgba(12, 74, 110, 0.85)', '#7dd3fc', 3)
        draw.text(g, `⚠️ 漲潮預警 ${leftSec}s`, pt.x, pt.y + 1, 26, '#e0f2fe')
      }
      return
    }
    for (const z of this.logic.floodZones) {
      if (z.phase === 'dry') continue
      g.save()
      if (z.phase === 'warning') {
        const blink = 0.25 + 0.22 * Math.sin(this.now * 12)
        g.fillStyle = `rgba(56, 189, 248, ${blink.toFixed(3)})`
        g.fillRect(z.x, z.y, z.w, z.h)

        g.strokeStyle = '#38bdf8'
        g.lineWidth = 5
        g.setLineDash([18, 12])
        g.strokeRect(z.x + 3, z.y + 3, z.w - 6, z.h - 6)
        g.setLineDash([])

        const leftSec = Math.max(1, Math.ceil(z.floodAt - this.now))
        const cx = z.x + z.w / 2
        const cy = z.y + z.h / 2
        draw.roundRect(g, cx - 138, cy - 26, 276, 52, 16, 'rgba(12, 74, 110, 0.85)', '#7dd3fc', 3)
        draw.text(g, `⚠️ 漲潮預警 ${leftSec}s`, cx, cy + 1, 26, '#e0f2fe')
      } else {
        // 已淹沒深水區
        const grad = g.createLinearGradient(z.x, z.y, z.x, z.y + z.h)
        grad.addColorStop(0, 'rgba(24, 100, 171, 0.88)')
        grad.addColorStop(1, 'rgba(12, 74, 110, 0.94)')
        if(!this.scene?.engine.renderer){g.fillStyle = grad
        g.fillRect(z.x, z.y, z.w, z.h)}

        // 動態水波紋
        g.beginPath()
        g.rect(z.x, z.y, z.w, z.h)
        g.clip()
        g.strokeStyle = 'rgba(186, 230, 253, 0.42)'
        g.lineWidth = 4
        const shift = (this.now * 55) % 90
        for (let wy = z.y + 28; wy < z.y + z.h; wy += 52) {
          g.beginPath()
          for (let wx = z.x - 90 + shift; wx < z.x + z.w + 90; wx += 90) {
            g.moveTo(wx, wy)
            g.quadraticCurveTo(wx + 22, wy - 10, wx + 45, wy)
            g.quadraticCurveTo(wx + 68, wy + 10, wx + 90, wy)
          }
          g.stroke()
        }
      }
      g.restore()
    }
  }

  private renderItems(g: CanvasRenderingContext2D) {
    // 找出每位空手玩家最近可撿的物品 id，畫提示圈
    const highlightIds = new Set<number>()
    for (const p of this.logic.players) {
      if (p.carryingId !== null) continue
      let bestId: number | null = null
      let bestDist = PICKUP_RADIUS
      for (const it of this.logic.items) {
        if (it.state !== 'ground') continue
        const d = Math.hypot(it.x - p.x, it.y - p.y)
        if (d <= bestDist) {
          bestDist = d
          bestId = it.id
        }
      }
      if (bestId !== null) highlightIds.add(bestId)
    }

    for (const it of this.logic.items) {
      if (it.state !== 'ground') continue
      if (this.scene?.engine.renderer) {
        if (it.kind === 'animal') {
          const pt = this.scene.projectLogic(it.x, it.y, 1.55)
          draw.roundRect(g, pt.x - 13, pt.y - 13, 26, 26, 13, '#ff4d4d')
          draw.text(g, '!', pt.x, pt.y, 18, '#fff')
        }
        continue
      }
      const bob = Math.sin(this.now * 4 + it.bobPhase) * 4
      const isAnimal = it.kind === 'animal'

      // 腳底陰影
      g.beginPath()
      g.ellipse(it.x, it.y + 18, 22, 9, 0, 0, Math.PI * 2)
      g.fillStyle = 'rgba(0,0,0,0.2)'
      g.fill()

      // 可撿取高亮圈
      if (highlightIds.has(it.id)) {
        g.save()
        g.beginPath()
        g.arc(it.x, it.y + bob, 32, 0, Math.PI * 2)
        g.strokeStyle = '#ffffff'
        g.lineWidth = 4
        g.setLineDash([8, 6])
        g.stroke()
        g.restore()
      }

      if(!this.scene?.engine.renderer){
      // 底圓
      g.beginPath()
      g.arc(it.x, it.y + bob, 24, 0, Math.PI * 2)
      g.fillStyle = isAnimal ? '#fff0f6' : '#fff9db'
      g.fill()
      g.lineWidth = 3.5
      g.strokeStyle = isAnimal ? '#f06595' : '#fab005'
      g.stroke()

      // Emoji
      g.font = '32px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(it.emoji, it.x, it.y + bob + 2)

      }
      // 動物求救小標記
      if (isAnimal) {
        draw.roundRect(g, it.x + 12, it.y + bob - 30, 22, 22, 11, '#ff4d4d')
        draw.text(g, '!', it.x + 23, it.y + bob - 18, 16, '#fff')
      }
    }
  }

  private renderGuideArrows(g: CanvasRenderingContext2D) {
    const active3d = !!this.scene?.engine.renderer
    for (const p of this.logic.players) {
      if (p.carryingId === null) continue
      const it = this.logic.item(p.carryingId)
      if (!it) continue
      const zone = DROP_ZONES.find((z) => z.accepts === it.kind)
      if (!zone) continue

      const dx = zone.x - p.x
      const dy = zone.y - p.y
      const dist = Math.hypot(dx, dy)
      if (dist < zone.r + 30) continue

      const p0 = active3d
        ? this.scene!.projectLogic(p.x + (dx / dist) * 40, p.y + (dy / dist) * 40, 0.8)
        : { x: p.x + (dx / dist) * 40, y: p.y + (dy / dist) * 40 }
      const p1 = active3d
        ? this.scene!.projectLogic(zone.x - (dx / dist) * (zone.r + 8), zone.y - (dy / dist) * (zone.r + 8), 0.8)
        : { x: zone.x - (dx / dist) * (zone.r + 8), y: zone.y - (dy / dist) * (zone.r + 8) }

      const roster = this.ctx.player(p.id)
      g.save()
      g.strokeStyle = roster?.hex ?? '#fff'
      g.globalAlpha = 0.65
      g.lineWidth = 5
      g.setLineDash([12, 10])
      g.beginPath()
      g.moveTo(p0.x, p0.y)
      g.lineTo(p1.x, p1.y)
      g.stroke()
      g.restore()
    }
  }

  private renderPlayers(g: CanvasRenderingContext2D) {
    if (this.scene?.engine.renderer) return
    for (const p of this.logic.players) {
      const rp = this.ctx.player(p.id)
      if (!rp) continue

      // 腳底陰影
      g.beginPath()
      g.ellipse(p.x, p.y + p.r - 2, p.r * 0.85, 10, 0, 0, Math.PI * 2)
      g.fillStyle = 'rgba(0,0,0,0.25)'
      g.fill()

      // 被水沖走閃光環
      if (this.now - p.washedAt < 0.65) {
        g.beginPath()
        g.arc(p.x, p.y, p.r + 12, 0, Math.PI * 2)
        g.strokeStyle = '#74c0fc'
        g.lineWidth = 6
        g.stroke()
      }

      if(!this.scene?.engine.renderer)draw.avatar(g, rp, p.x, p.y, p.r)

      // 頭頂扛著的物品
      if (p.carryingId !== null&&!this.scene?.engine.renderer) {
        const it = this.logic.item(p.carryingId)
        if (it) {
          const carryY = p.y - p.r - 24 + Math.sin(this.now * 10) * 3
          g.beginPath()
          g.arc(p.x, carryY, 22, 0, Math.PI * 2)
          g.fillStyle = it.kind === 'animal' ? '#ffe066' : '#b2f2bb'
          g.fill()
          g.lineWidth = 3.5
          g.strokeStyle = '#ffffff'
          g.stroke()

          g.font = '30px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
          g.textAlign = 'center'
          g.textBaseline = 'middle'
          g.fillText(it.emoji, p.x, carryY + 2)
        }
      }

      // 名字膠囊
      draw.roundRect(g, p.x - 42, p.y + p.r + 4, 84, 24, 10, 'rgba(0,0,0,0.55)')
      draw.text(g, rp.name.slice(0, 6), p.x, p.y + p.r + 17, 15, '#ffffff', 'center', 700)
    }
  }

  private renderEffects(g: CanvasRenderingContext2D) {
    const active3d = !!this.scene?.engine.renderer
    // 水花圈
    this.splashes = this.splashes.filter((s) => this.now - s.at < 0.6)
    for (const s of this.splashes) {
      const sp = active3d ? this.scene!.projectLogic(s.x, s.y, 0.5) : { x: s.x, y: s.y }
      const t = (this.now - s.at) / 0.6
      g.save()
      g.globalAlpha = 1 - t
      g.beginPath()
      g.arc(sp.x, sp.y, 24 + t * 65, 0, Math.PI * 2)
      g.strokeStyle = '#bae6fd'
      g.lineWidth = 6 * (1 - t)
      g.stroke()
      g.restore()
    }

    // 飄字
    this.floats = this.floats.filter((f) => this.now - f.at < 1.1)
    for (const f of this.floats) {
      const fp = active3d ? this.scene!.projectLogic(f.x, f.y, 2.2) : { x: f.x, y: f.y }
      const t = (this.now - f.at) / 1.1
      g.save()
      g.globalAlpha = 1 - t * t
      draw.text(g, f.text, fp.x, fp.y - t * 48, 28, f.color)
      g.restore()
    }
  }

  private renderHud(g: CanvasRenderingContext2D) {
    // 中央倒數條（660..1260）
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 左側：個人分數徽章（避開中央 660..1260）
    const n = this.logic.players.length
    const maxW = 610
    const startX = 32
    const gap = 8
    const cardW = Math.min(144, Math.floor((maxW - gap * (n - 1)) / n))
    const topScore = Math.max(0, ...this.logic.players.map((p) => p.score))

    this.logic.players.forEach((p: Rescuer, i: number) => {
      const rp = this.ctx.player(p.id)
      if (!rp) return
      const x = startX + i * (cardW + gap)
      const isLeader = topScore > 0 && p.score === topScore
      draw.roundRect(g, x, 18, cardW, 64, 14, 'rgba(0,0,0,0.42)', isLeader ? '#ffd43b' : rp.hex, isLeader ? 3.5 : 2.5)
      if (cardW >= 100) {
        draw.text(g, rp.emoji, x + 22, 50, 26)
        draw.text(g, `${p.score}`, x + cardW - 12, 42, 24, '#ffffff', 'right', 900)
        draw.text(g, `🐾${p.animalsRescued} 📦${p.suppliesRescued}`, x + cardW - 12, 66, 13, 'rgba(255,255,255,0.78)', 'right', 700)
      } else {
        draw.text(g, rp.emoji, x + cardW / 2, 36, 22)
        draw.text(g, `${p.score}`, x + cardW / 2, 64, 19, '#ffffff', 'center', 900)
      }
    })

    // 右側：全隊目標進度條 & 剩餘目標（1284 起，右緣讓開設定齒輪）
    const bx = 1284
    const bw = draw.safeRight(18, 82) - bx
    draw.roundRect(g, bx, 18, bw, 64, 16, 'rgba(0,0,0,0.42)', this.logic.bonusAwarded ? '#ffd43b' : 'rgba(255,255,255,0.28)', 3)

    const ratio = Math.min(1, this.logic.teamScore / Math.max(1, this.logic.teamGoal))
    const barX = bx + 14
    const barY = 50
    const leftX = bx + bw - 214
    const barW = leftX - barX - 16
    const barH = 22
    draw.roundRect(g, barX, barY, barW, barH, 11, 'rgba(255,255,255,0.16)')
    if (ratio > 0) {
      draw.roundRect(g, barX, barY, Math.max(22, barW * ratio), barH, 11, this.logic.bonusAwarded ? '#ffd43b' : '#40c057')
    }

    const goalLabel = this.logic.bonusAwarded
      ? `⭐ 全隊達標 +${TEAM_BONUS}！(${this.logic.teamScore}分)`
      : `全隊救援目標：${this.logic.teamScore} / ${this.logic.teamGoal}`
    draw.text(g, goalLabel, barX, 34, 18, this.logic.bonusAwarded ? '#ffe066' : '#ffffff', 'left', 800)

    const leftItems = Math.max(0, this.logic.totalItems - this.logic.rescuedCount)
    draw.roundRect(g, leftX, 28, 198, 44, 12, 'rgba(255,255,255,0.12)')
    draw.text(g, `剩餘待救：${leftItems} 件`, leftX + 99, 51, 20, '#e0f2fe', 'center', 800)
  }

  private renderBanner(g: CanvasRenderingContext2D) {
    const age = this.now - this.banner.at
    if (age < 0 || age > 3.2 || !this.banner.text) return
    const alpha = age > 2.6 ? (3.2 - age) / 0.6 : 1
    g.save()
    g.globalAlpha = Math.max(0, Math.min(1, alpha))
    draw.roundRect(g, 480, 114, 960, 56, 28, 'rgba(10, 25, 47, 0.84)', this.banner.color, 3)
    draw.text(g, this.banner.text, 960, 143, 28, this.banner.color)
    g.restore()
  }
}

export default defineGame({
  gameId: '110-rescue-op',
  thumbnail: '🚁',
  instructions: [
    '搖桿移動、靠近受困小動物（🐶🐱🐰🦊）或補給箱（📦）按「搬運」扛起',
    '小動物送回 🚁 直升機坪（+30 分）、補給箱送回 ⛺ 避難所（+15 分）',
    '漲潮預警時快撤離低窪區！全隊分數達標全員額外 +100 分，清空全目標提早過關',
  ],
  controller: { type: 'joystick', actionButton: '搬運' },
  scoring: { unit: '分' },
  create: (ctx) => new RescueOpGame(ctx),
})
