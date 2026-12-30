import * as THREE from 'three'
import { defineGame, draw, three, type Canvas2D, type GameContext, type MiniGame, type PlayerInput, type RosterPlayer } from '@/sdk'
import { realSeconds } from '@/sdk/time-scale'
import {
  BOT_PROFILES,
  BubbleKart3DLogic,
  type BubbleKart3DEvent,
  type KartItemType,
  type KartRenderSnapshot,
} from './logic'
import { KartWorld3D, type KartPaletteEntry } from './scene3d'

const ITEM_ICON: Record<KartItemType, string> = {
  water_fly: '🫧',
  water_bomb: '💧',
  banana: '🍌',
  nitro: '🚀',
  shield: '🛡️',
  magnet: '🧲',
}

interface BannerItem {
  text: string
  color: string
  life: number
  maxLife: number
}

export interface KartLabelInput {
  id: string
  rank: number
  name: string
  hex: string
  sx: number
  sy: number
}

export interface PlacedKartLabel {
  id: string
  text: string
  size: number
  hex: string
  sx: number
  sy: number
  width: number
  height: number
}

export function layoutKartLabels(
  items: readonly KartLabelInput[],
  measure: (text: string, size: number) => number,
): PlacedKartLabel[] {
  const height = 26
  const ordered = [...items].sort((a, b) => b.sy - a.sy)
  const placed: PlacedKartLabel[] = []
  for (const item of ordered) {
    const fitted = draw.fitLabel(measure, `#${item.rank} ${item.name}`, 176, 15, 11)
    const width = Math.max(96, Math.min(194, Math.ceil(measure(fitted.text, fitted.size)) + 22))
    const free = (y: number) =>
      !placed.some((other) => Math.abs(other.sx - item.sx) < (other.width + width) * 0.5 + 4 && Math.abs(other.sy - y) < 26)
    // 近車優先貼緊車頂，遠車若重疊先往上錯開；上方到頂了就改往下找空位，不會疊在一起
    let sy = item.sy
    while (!free(sy) && sy - 28 >= 96) sy -= 28
    if (!free(sy)) {
      sy = Math.max(96, item.sy)
      while (!free(sy)) sy += 28
    }
    placed.push({ id: item.id, text: fitted.text, size: fitted.size, hex: item.hex, sx: item.sx, sy, width, height })
  }
  return placed
}

class BubbleKart3DGame implements MiniGame {
  private logic!: BubbleKart3DLogic
  private engine!: three.PartyThreeEngine
  private world!: KartWorld3D
  private hud!: Canvas2D
  private palette: KartPaletteEntry[] = []
  private started = false
  private now = 0
  private lastPhoneSync = -1
  private camTargetId: string | null = null
  private banners: BannerItem[] = []
  private lastSnap!: KartRenderSnapshot

  constructor(private ctx: GameContext) {}

  initialize() {
    const track = typeof this.ctx.options?.track === 'number' ? this.ctx.options.track : 0
    const lapCount = typeof this.ctx.options?.lapCount === 'number' ? this.ctx.options.lapCount : 2
    const itemsEnabled = this.ctx.options?.items === 0 ? false : true

    this.logic = new BubbleKart3DLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
      { track, lapCount, itemsEnabled },
    )

    this.palette = this.logic.players.map((p) => {
      const human = this.ctx.player(p.id)
      const prof = this.profileOf(p.id)
      return {
        id: p.id,
        hex: prof.hex,
        roster: human ?? {
          id: p.id,
          name: prof.name,
          avatar: '',
          color: 'blue',
          hex: prof.hex,
          character: 'bear',
          emoji: prof.emoji,
        },
      }
    })

    const tr = this.logic.track
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: tr.skyTop,
      skyBottom: tr.skyBottom,
      fogColor: tr.fogColor,
      fogNear: 160,
      fogFar: 760,
      fov: 64,
    })
    // 大尺度 700m 賽道需放大或隱藏 PartyThreeEngine 預設小天空球，避免外圍賽道穿出天空球
    this.engine.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.SphereGeometry) {
        obj.scale.setScalar(10)
      } else if (obj instanceof THREE.Points) {
        obj.visible = tr.theme === 'neon'
        obj.scale.setScalar(10)
      }
    })

    this.world = new KartWorld3D(this.engine.scene, tr, this.palette)
    this.hud = this.ctx.createCanvas()

    this.lastSnap = this.logic.getSnapshot()
    this.world.syncSnapshot(this.lastSnap, 1 / 60, 0, true)
    const leader = this.logic.getRankedPlayers()[0]
    if (leader) {
      this.camTargetId = leader.id
      this.world.updateChaseCamera(this.engine.camera, leader.id, 1 / 60, 0, 0, 11.4, 5.4)
    }
    this.engine.render()
    this.renderHud()
  }

  /** 在 3、2、1 倒數開始前先預載完所有真實 GLB、PBR、HDRI 與 VRoid 本尊角色，開跑即全程 60 FPS 零停格 */
  async loadAssets() {
    this.syncPhones(true)
    await this.world.ready
    await new Promise<void>((resolve) => {
      this.ctx.setTimeout(() => resolve(), 1500)
    })
    this.engine.render()
  }

  start() {
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(138)
    this.syncPhones(true)
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.logic.over) return
    const d = input.inputData ?? {}
    if (input.inputType === 'axis') {
      this.logic.setSteer(input.playerId, Number(d.x) || 0)
    } else if (input.inputType === 'drift') {
      const ev = this.logic.setDrift(input.playerId, Boolean(d.held))
      if (ev.length > 0) this.handleEvents(ev)
    } else if (input.inputType === 'press') {
      if (d.id === 'nitro') {
        const ev = this.logic.triggerNitro(input.playerId)
        if (ev.length > 0) this.handleEvents(ev)
      } else if (d.id === 'item' || d.id === 'a') {
        const ev = this.logic.triggerItem(input.playerId)
        if (ev.length > 0) this.handleEvents(ev)
      } else if (d.id === 'b') {
        const ev = this.logic.setDrift(input.playerId, true)
        if (ev.length > 0) this.handleEvents(ev)
      }
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0.001, dt))

    if (this.started && !this.logic.over) {
      const events = this.logic.step(safeDt, now)
      if (events.length > 0) this.handleEvents(events)
    }

    this.lastSnap = this.logic.getSnapshot()
    this.world.syncSnapshot(this.lastSnap, safeDt, now, true)

    // 大螢幕 3D 轉播鏡頭：固定平順跟拍同一位主角車手（直到完賽才切換），杜絕中途跳鏡頭抖動
    const ranked = this.logic.getRankedPlayers()
    const currentFocus = this.camTargetId ? this.logic.getPlayer(this.camTargetId) : undefined
    const focusKart = currentFocus && !currentFocus.finished ? currentFocus : ranked.find((p) => !p.finished) ?? ranked[0]
    if (focusKart) {
      this.camTargetId = focusKart.id
      const boostLv: 0 | 1 | 2 = focusKart.boostTimer > 0 ? 2 : focusKart.miniBoostTimer > 0 ? 1 : 0
      this.world.updateChaseCamera(this.engine.camera, focusKart.id, safeDt, boostLv, now, 11.4, 5.4)
    }

    this.engine.render()
    this.updateBanners(safeDt)
    this.renderHud()

    if (this.started && now - this.lastPhoneSync >= 0.085) {
      this.syncPhones(false)
      this.lastPhoneSync = now
    }
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    this.ctx.audio.resumeBgm()
  }

  onPlayerDisconnected(playerId: string) {
    this.logic.onDisconnect(playerId)
  }

  getResult() {
    if (!this.logic.over) return null
    return {
      scores: this.logic.scores(),
      details: this.logic.details(),
    }
  }

  destroy() {
    this.ctx.audio.stopBgm()
    this.world?.dispose()
    this.engine?.dispose()
  }

  private profileOf(id: string): { name: string; hex: string; emoji: string } {
    const human: RosterPlayer | undefined = this.ctx.player(id)
    if (human) return { name: human.name, hex: human.hex, emoji: human.emoji }
    const bot = BOT_PROFILES.find((b) => b.id === id)
    if (bot) return { name: bot.name, hex: bot.hex, emoji: bot.emoji }
    return { name: '?', hex: '#38bdf8', emoji: '🏎️' }
  }

  private pushBanner(text: string, color: string, duration = 1.4) {
    this.banners.unshift({ text, color, life: duration, maxLife: duration })
    if (this.banners.length > 3) this.banners.length = 3
  }

  private handleEvents(events: BubbleKart3DEvent[]) {
    for (const e of events) {
      if (e.type === 'pickup') {
        this.ctx.audio.score()
      } else if (e.type === 'nitro') {
        this.ctx.audio.whoosh()
        this.pushBanner(`🚀 ${this.profileOf(e.playerId).name} 啟動超級氮氣！`, '#38bdf8', 1.2)
      } else if (e.type === 'miniBoost' || e.type === 'boostPad') {
        this.ctx.audio.whoosh()
      } else if (e.type === 'waterSplash') {
        this.ctx.audio.hit()
      } else if (e.type === 'bubbleHit') {
        this.ctx.audio.fail()
        this.pushBanner(`🫧 ${this.profileOf(e.targetId).name} 被水泡困住了！`, '#7dd3fc', 1.4)
      } else if (e.type === 'spinHit') {
        this.ctx.audio.fail()
        this.pushBanner(`🍌 ${this.profileOf(e.targetId).name} 踩到香蕉皮打滑！`, '#fde047', 1.2)
      } else if (e.type === 'shieldBlock') {
        this.ctx.audio.beep(680, 0.12, 'sine', 0.25)
        this.pushBanner(`🛡️ ${this.profileOf(e.playerId).name} 護盾完美擋下！`, '#22d3ee', 1.2)
      } else if (e.type === 'lap') {
        this.ctx.audio.beep(580, 0.1, 'triangle', 0.22)
        this.pushBanner(`🏁 ${this.profileOf(e.playerId).name} 進入第 ${e.lap} 圈！`, '#fef08a', 1.3)
      } else if (e.type === 'finish') {
        this.ctx.audio.success()
        this.pushBanner(`🏆 ${this.profileOf(e.playerId).name} 第 ${e.rank} 名衝線！`, '#4ade80', 2.0)
      }
    }
  }

  private updateBanners(dt: number) {
    for (let i = this.banners.length - 1; i >= 0; i--) {
      this.banners[i]!.life -= dt
      if (this.banners[i]!.life <= 0) this.banners.splice(i, 1)
    }
  }

  private syncPhones(force: boolean) {
    if (!force && !this.started) return
    for (const p of this.ctx.players) {
      const kp = this.logic.getPlayer(p.id)
      if (!kp) continue
      this.ctx.sendToPlayers(
        {
          locked: kp.finished,
          kartView: {
            selfId: p.id,
            palette: this.palette,
            snap: this.lastSnap,
          },
        },
        [p.id],
      )
    }
  }

  private renderHud() {
    const { g } = this.hud
    g.clearRect(0, 0, draw.W, draw.H)

    // 輸出導航提示供 E2E Bot 循跡高速甩尾
    const samples = this.logic.track.samples
    const n = samples.length
    this.hud.canvas.dataset.kartNav = JSON.stringify(
      this.logic.players.map((p) => {
        const look = samples[(p.sampleIndex + 5) % n]!
        const desired = Math.atan2(look.x - p.x, look.z - p.z)
        let diff = desired - p.heading
        while (diff > Math.PI) diff -= Math.PI * 2
        while (diff < -Math.PI) diff += Math.PI * 2
        return {
          steer: +Math.max(-1, Math.min(1, -diff * 2.0)).toFixed(2),
          drift: Math.abs(diff) > 0.4 && p.speed > 34,
          item: Boolean(p.item),
          nitro: p.nitroStock > 0,
          fin: p.finished,
        }
      }),
    )

    const ranked = this.logic.getRankedPlayers()

    // 0. 在每台可見 3D 卡丁車頭頂繪製清楚的跑跑名次＋名字浮動膠囊
    this.renderKartLabels(g, ranked)

    // 1. 左上賽道標題
    draw.roundRect(g, 28, 24, 460, 80, 18, 'rgba(15, 23, 42, 0.78)', '#38bdf8', 2.5)
    draw.text(g, `🏎️ 3D 泡泡卡丁車｜${this.logic.track.name}`, 258, 52, 24, '#ffffff', 'center', 900)
    const modeTxt = this.logic.itemsEnabled ? '經典道具賽' : '純競速甩尾賽'
    draw.text(g, `${modeTxt} · 共 ${this.logic.lapCount} 圈 · 單圈 ${Math.round(this.logic.track.totalLength)}m`, 258, 82, 16, '#93c5fd', 'center', 700)

    // 2. 正上方剩餘時間條
    const leftSec = Math.max(0, this.logic.duration - this.now)
    draw.timerBar(g, realSeconds(leftSec, this.ctx.timeScale), realSeconds(this.logic.duration, this.ctx.timeScale))

    // 3. 右上即時戰況排名榜（精簡半透明）
    const panelW = 340
    const rowH = 52
    const panelH = 54 + ranked.length * (rowH + 6) + 12
    const panelX = draw.safeRight(24, 24 + panelH) - panelW
    draw.roundRect(g, panelX, 24, panelW, panelH, 20, 'rgba(15, 23, 42, 0.76)', '#334155', 2)
    draw.text(g, '🏆 即時排名', panelX + panelW / 2, 52, 22, '#fde047', 'center', 900)

    ranked.forEach((kp, idx) => {
      const y = 74 + idx * (rowH + 6)
      const prof = this.profileOf(kp.id)
      draw.roundRect(
        g,
        panelX + 12,
        y,
        panelW - 24,
        rowH,
        12,
        idx === 0 ? 'rgba(30, 58, 138, 0.72)' : 'rgba(30, 41, 59, 0.7)',
        idx === 0 ? '#facc15' : prof.hex,
        idx === 0 ? 2.5 : 1.5,
      )
      draw.text(g, `#${idx + 1}`, panelX + 36, y + 26, 20, idx === 0 ? '#fde047' : '#cbd5e1', 'center', 900)
      g.fillStyle = prof.hex
      g.beginPath()
      g.arc(panelX + 68, y + 26, 10, 0, Math.PI * 2)
      g.fill()
      draw.fitText(g, prof.name, panelX + 86, y + 19, panelW - 166, 17, 12, '#ffffff', 'left', 800)
      draw.text(
        g,
        kp.finished ? '🏁 已完賽' : `第 ${Math.min(this.logic.lapCount, kp.lap + 1)}/${this.logic.lapCount} 圈`,
        panelX + 86,
        y + 39,
        13,
        kp.finished ? '#4ade80' : '#94a3b8',
        'left',
        700,
      )
      const badge = kp.item ? ITEM_ICON[kp.item] : kp.nitroStock > 0 ? `🚀×${kp.nitroStock}` : `${Math.round(kp.speed * 3.4)}`
      draw.text(g, badge, panelX + panelW - 26, y + 26, kp.item ? 22 : 16, '#e2e8f0', 'right', 800)
    })

    // 4. 左下全場賽道雷達小地圖（顯示整條大賽道與所有車手位置）
    this.renderMinimap(g)

    // 5. 中下領先車手速度表、海拔高度與氮氣條（移除閃爍速度線，保持畫面 100% 穩定舒適）
    const focusPlayer = (this.camTargetId ? this.logic.getPlayer(this.camTargetId) : undefined) ?? ranked[0]
    if (focusPlayer) {
      const boostLv: 0 | 1 | 2 = focusPlayer.boostTimer > 0 ? 2 : focusPlayer.miniBoostTimer > 0 ? 1 : 0
      const prof = this.profileOf(focusPlayer.id)
      const cx = draw.W / 2
      draw.roundRect(g, cx - 260, draw.H - 114, 520, 90, 22, 'rgba(15, 23, 42, 0.82)', boostLv === 2 ? '#38bdf8' : prof.hex, boostLv === 2 ? 3.5 : 2.5)
      draw.fitText(g, `🎥 ${prof.name}`, cx - 234, draw.H - 84, 268, 20, 14, '#ffffff', 'left', 800)
      draw.text(g, `海拔 ${Math.round(focusPlayer.y)}m`, cx - 234, draw.H - 60, 15, '#93c5fd', 'left', 700)
      draw.text(
        g,
        `${Math.round(focusPlayer.speed * 3.4)} km/h`,
        cx + 234,
        draw.H - 76,
        boostLv === 2 ? 36 : 32,
        boostLv === 2 ? '#38bdf8' : boostLv === 1 ? '#fb923c' : '#fde047',
        'right',
        900,
      )
      draw.roundRect(g, cx - 234, draw.H - 44, 468, 14, 7, '#0f172a')
      const pct = Math.max(0, Math.min(1, focusPlayer.nitroGauge / 100))
      if (pct > 0.01) {
        draw.roundRect(g, cx - 234, draw.H - 44, Math.max(12, 468 * pct), 14, 7, focusPlayer.nitroStock > 0 ? '#38bdf8' : '#f59e0b')
      }
    }

    // 6. 事件彈幕（中上方，深色高對比底板確保在明亮天空前依然清晰醒目）
    this.banners.forEach((b, idx) => {
      const alpha = Math.min(1, (b.life / b.maxLife) * 1.8)
      g.save()
      g.globalAlpha = alpha
      draw.roundRect(g, draw.W / 2 - 280, 118 + idx * 50, 560, 42, 21, 'rgba(15, 23, 42, 0.94)', b.color, 2.5)
      draw.text(g, b.text, draw.W / 2, 139 + idx * 50, 21, '#ffffff', 'center', 900)
      g.restore()
    })

    // 7. 衝線 12 秒倒數警戒
    const cd = this.logic.remainingFinishCountdown()
    if (cd !== null && !this.logic.over) {
      draw.roundRect(g, draw.W / 2 - 190, 270, 380, 62, 18, 'rgba(185, 28, 28, 0.9)', '#fde047', 3)
      draw.text(g, `🏁 衝線倒數 ${Math.ceil(realSeconds(cd, this.ctx.timeScale))} 秒`, draw.W / 2, 301, 28, '#fef08a', 'center', 900)
    }
  }

  private renderKartLabels(g: CanvasRenderingContext2D, ranked: ReturnType<BubbleKart3DLogic['getRankedPlayers']>) {
    const rankMap = new Map<string, number>()
    ranked.forEach((p, idx) => rankMap.set(p.id, idx + 1))
    const cam = this.engine.camera
    const v = new THREE.Vector3()
    const items: KartLabelInput[] = []
    for (const kp of this.logic.players) {
      v.set(kp.x, kp.y + 3.2, kp.z)
      v.project(cam)
      if (v.z < -1 || v.z > 1) continue
      const sx = (v.x * 0.5 + 0.5) * draw.W
      const sy = (-v.y * 0.5 + 0.5) * draw.H
      if (sx < 60 || sx > draw.W - 60 || sy < 90 || sy > draw.H - 130) continue
      const prof = this.profileOf(kp.id)
      const rk = rankMap.get(kp.id) ?? 1
      items.push({ id: kp.id, rank: rk, name: prof.name, hex: prof.hex, sx, sy })
    }
    const measure = (t: string, px: number) => {
      g.font = `800 ${px}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
      const w = g.measureText?.(t)?.width
      return typeof w === 'number' && Number.isFinite(w) && w > 0 ? w : draw.measureApprox(t, px)
    }
    for (const label of layoutKartLabels(items, measure)) {
      draw.roundRect(g, label.sx - label.width / 2, label.sy - 14, label.width, label.height, 13, 'rgba(15, 23, 42, 0.86)', label.hex, 2)
      draw.text(g, label.text, label.sx, label.sy - 1, label.size, '#ffffff', 'center', 800)
    }
  }

  private renderMinimap(g: CanvasRenderingContext2D) {
    const tr = this.logic.track
    const boxW = 290
    const boxH = 220
    const bx = 28
    const by = draw.H - boxH - 24
    draw.roundRect(g, bx, by, boxW, boxH, 20, 'rgba(15, 23, 42, 0.78)', '#475569', 2)

    const { minX, maxX, minZ, maxZ } = tr.bounds
    const spanX = Math.max(1, maxX - minX)
    const spanZ = Math.max(1, maxZ - minZ)
    const pad = 22
    const scale = Math.min((boxW - pad * 2) / spanX, (boxH - pad * 2) / spanZ)
    const ox = bx + (boxW - spanX * scale) / 2
    const oy = by + (boxH - spanZ * scale) / 2
    const mapPt = (x: number, z: number) => ({
      x: ox + (x - minX) * scale,
      y: oy + (z - minZ) * scale,
    })

    // 畫出完整賽道輪廓
    g.save()
    g.beginPath()
    tr.samples.forEach((s, i) => {
      const p = mapPt(s.x, s.z)
      if (i === 0) g.moveTo(p.x, p.y)
      else g.lineTo(p.x, p.y)
    })
    g.closePath()
    g.strokeStyle = 'rgba(226, 232, 240, 0.75)'
    g.lineWidth = 7
    g.lineJoin = 'round'
    g.stroke()
    g.strokeStyle = '#0f172a'
    g.lineWidth = 3
    g.stroke()

    // 起點白線
    const st = mapPt(tr.samples[0]!.x, tr.samples[0]!.z)
    g.fillStyle = '#fde047'
    g.beginPath()
    g.arc(st.x, st.y, 4.5, 0, Math.PI * 2)
    g.fill()

    // 所有車手點位
    for (const kp of this.logic.players) {
      const pt = mapPt(kp.x, kp.z)
      const prof = this.profileOf(kp.id)
      g.fillStyle = prof.hex
      g.beginPath()
      g.arc(pt.x, pt.y, 6.5, 0, Math.PI * 2)
      g.fill()
      g.strokeStyle = '#ffffff'
      g.lineWidth = 2
      g.stroke()
    }
    g.restore()
  }
}

export default defineGame({
  gameId: '302-bubble-kart',
  thumbnail: '🏎️',
  instructions: [
    '每人手機直接以 3D 第三人稱追尾視角駕駛自己的卡丁車！左手左右轉向，自動油門高速奔馳；起跑位置每局抽籤。',
    '過彎按住「甩尾」側滑集氣，放開觸發小噴；集滿氮氣按「氮氣」極速衝刺！',
    '撞破彩色 3D 問號箱取得水蒼蠅、大水球、香蕉皮、護盾與磁鐵，最快跑完 5 大主題賽道者奪冠！',
  ],
  controller: {
    type: 'joystick',
    kartChase: true,
  },
  scoring: {
    lowerIsBetter: false,
    unit: '競速分',
  },
  create: (ctx) => new BubbleKart3DGame(ctx),
})
