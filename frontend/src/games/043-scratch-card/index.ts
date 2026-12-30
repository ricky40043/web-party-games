import { realSeconds } from '@/sdk/time-scale'
import { PhoneVisualSync, visibleScratchCells, type PhoneVisual } from '@/sdk/phone-visual'
import * as THREE from 'three'
import {
  defineGame,
  draw,
  three,
  type Canvas2D,
  type ControllerState,
  type GameContext,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import { MASK, REVEAL_TIME, ROUND_TIME, ROUNDS, ScratchLogic, WRONG_LOCK } from './logic'
import { buildCarnivalDecor, type CarnivalDecor } from './scene3d'

const SCREEN_W = 14.2
const SCREEN_H = (SCREEN_W * 9) / 16 // 7.9875，與 1280×720 嚴格 16:9 對應
const PODIUM_SEC = 5.5

interface CellRect {
  x: number
  y: number
  w: number
  h: number
  cx: number
}

function screenGrid(count: number, top: number, bottom: number, width = 1280, padX = 24): CellRect[] {
  const n = Math.max(1, count)
  const cols = n <= 4 ? n : n <= 6 ? 3 : 4
  const rows = Math.ceil(n / cols)
  const gapX = 16
  const gapY = 14
  const availW = width - padX * 2
  const availH = bottom - top
  const w = (availW - gapX * (cols - 1)) / cols
  const h = (availH - gapY * (rows - 1)) / rows
  const out: CellRect[] = []
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols)
    const c = i % cols
    const rowItems = r === rows - 1 ? n - r * cols : cols
    const rowW = rowItems * w + (rowItems - 1) * gapX
    const startX = (width - rowW) / 2
    const x = startX + c * (w + gapX)
    const y = top + r * (h + gapY)
    out.push({ x, y, w, h, cx: x + w / 2 })
  }
  return out
}

function cardProgress(mask: Uint8Array): number {
  let open = 0
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] === 0) open++
  }
  return mask.length ? open / mask.length : 0
}

class ScratchCard implements MiniGame {
  private phoneVisual?: PhoneVisualSync
  private syncPhoneVisual(targets?: string[]) {
    if (!this.started || this.podiumStartAt !== null) return
    ;(this.phoneVisual ??= new PhoneVisualSync(this.ctx)).update(this.now, id => this.buildPhoneVisual(id), targets)
  }
  private buildPhoneVisual(id: string): PhoneVisual | null {
    if(this.logic.phase!=='playing')return null
const card=this.logic.players.get(id)?.card;if(!card)return null
return {kind:'scratch',title:'找出 '+this.logic.theme.target,cells:visibleScratchCells(card.cells,card.mask,MASK),mask:Array.from(card.mask).join(''),resolution:MASK,round:this.logic.round}
  }
  private logic!: ScratchLogic
  private engine!: three.PartyThreeEngine
  private stage!: three.ShowStageRefs
  private decor!: CarnivalDecor
  private podium!: three.PodiumRig
  private particles!: three.ParticleSystem
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null

  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()
  private flash = new Map<string, { at: number; ok: boolean; cell: number; points?: number }>()
  private scratchUntil = new Map<string, number>()
  private hitUntil = new Map<string, number>()
  private sparkCooldown = new Map<string, number>()

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3(0, 4.25, -2.6)

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new ScratchLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
      this.ctx.options?.rounds ?? ROUNDS,
    )

    // 1. 建立 Three.js Low Poly 3D 嘉年華舞台引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x3b0764,
      skyBottom: 0x9d174d,
      fogColor: 0x581c87,
      fogNear: 42,
      fogFar: 135,
      fov: 42,
    })

    // 2. 共用 3D 綜藝大螢幕舞台 + 1～8 隻動物選手與搶答台
    this.stage = three.buildShowStage(this.ctx.players, {
      floorColor: 0x4c1d95,
      wallColor: 0x2e1065,
      screenW: SCREEN_W,
      screenH: SCREEN_H,
    })

    // 3. 嘉年華專屬 3D 裝飾（旋轉巨型金幣、彩燈串、紅白雨棚、漂浮星星）
    this.decor = buildCarnivalDecor(SCREEN_W, SCREEN_H)
    this.stage.root.add(this.decor.group)
    this.engine.scene.add(this.stage.root)

    // 4. 共用 3D 頒獎台（置於遠處 Z=80，賽後切換鏡頭）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 5. 3D 粒子系統（銀色刮卡星光、金色大獎星光、嘉年華彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 6. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 依人數動態設定最佳鏡頭位置（1～8 人大螢幕與前排動物全數清晰入鏡）
    const baseZ = this.stageCamZ()
    this.camPos.set(0, 5.5, baseZ + 3.2)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    this.renderScreen()
    this.engine.render()
    this.renderHud()

    // 賽前倒數預覽：平順運鏡 + 旋轉金幣 + 角色呼吸
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.stage.updateAmbient(dt, this.preTime)
      this.decor.update(this.preTime)
      this.stage.chars.forEach((ch) => ch.update(dt))

      const p = Math.min(1, this.preTime / 2.4)
      const ease = 1 - Math.pow(1 - p, 3)
      const desiredPos = new THREE.Vector3(
        Math.sin(this.preTime * 0.5) * 0.45,
        THREE.MathUtils.lerp(5.5, 4.75, ease),
        THREE.MathUtils.lerp(baseZ + 3.2, baseZ, ease),
      )
      this.camPos.lerp(desiredPos, Math.min(1, dt * 6))
      this.engine.camera.position.copy(this.camPos)
      this.engine.camera.lookAt(this.camLook)

      this.renderScreen()
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  private stageCamZ(): number {
    const n = this.ctx.players.length
    return 11.4 + Math.max(0, n - 4) * 0.62
  }

  start() {
    this.started = true
    this.logic.phaseStart = this.now
    this.ctx.audio.go()
    this.ctx.audio.startBgm(144)
    this.announce()
  }

  private announce() {
    const t = this.logic.theme
    this.ctx.players.forEach((p) => {
      this.resetDeskLight(p.id, p.hex)
      this.sendTo(p.id, {
        prompt: `第 ${this.logic.round + 1} / ${this.logic.rounds} 張：刮開找出 ${t.target}（${t.name}）`,
        score: '拖曳＝刮開，看到後在那裡點一下',
        locked: false,
      })
    })
    this.ctx.audio.whoosh()
  }

  private resetDeskLight(id: string, hex: string) {
    const mat = this.stage.deskLights.get(id)
    if (!mat) return
    mat.color.setHex(0xffffff)
    mat.emissive.set(hex)
    mat.emissiveIntensity = 0.45
  }

  private setDeskLight(id: string, colorHex: number, emissiveHex: number, intensity: number) {
    const mat = this.stage.deskLights.get(id)
    if (!mat) return
    mat.color.setHex(colorHex)
    mat.emissive.setHex(emissiveHex)
    mat.emissiveIntensity = intensity
  }

  /** 手機個人狀態：同一人 300ms 內最多一次，太快的合併排隊 */
  private sendTo(id: string, state: ControllerState) {
    const last = this.lastSent.get(id) ?? -9
    const merged = { ...this.pending.get(id), ...state }
    if (this.now - last >= 0.3) {
      this.lastSent.set(id, this.now)
      this.pending.delete(id)
      this.ctx.sendToPlayers(merged, [id])
    } else {
      this.pending.set(id, merged)
    }
  }

  private triggerScratchFx(id: string) {
    this.scratchUntil.set(id, this.now + 0.34)
    const lastSpark = this.sparkCooldown.get(id) ?? -9
    if (this.now - lastSpark >= 0.11) {
      this.sparkCooldown.set(id, this.now)
      const ch = this.stage.chars.get(id)
      if (ch) {
        const pos = ch.root.position
        this.particles.spawnSparks(pos.x, 1.45, pos.z + 0.85, 0xe2e8f0, 5)
      }
      this.ctx.audio.beep(860 + this.ctx.random() * 340, 0.026, 'triangle', 0.024)
    }
  }

  onPlayerInput(input: PlayerInput) {
    if (this.podiumStartAt !== null) return
    const d = input.inputData ?? {}
    const x = Number(d.x)
    const y = Number(d.y)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    const p = { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) }
    const id = input.playerId

    // Judge at the moment the player touched the card (phone clock), not when the message arrived.
    const at = Math.max(0, this.now - Math.min(0.5, Math.max(0, (this.ctx.now() - this.ctx.inputTime(input)) / 1000)))
    if (input.inputType === 'tap') {
      const ok = this.logic.tap(id, p, at)
      if (ok) this.triggerScratchFx(id)
      return
    }
    if (input.inputType !== 'drag') return

    const down = Number(d.down) === 1
    const round = this.logic.round
    const canScratch =
      down &&
      this.logic.phase === 'playing' &&
      !this.logic.hasFound(id) &&
      !this.logic.isLocked(id, this.now)

    const res = this.logic.drag(id, p, down, at)

    if (canScratch) {
      this.triggerScratchFx(id)
    }

    if (res.result === 'correct') {
      this.flash.set(id, { at: this.now, ok: true, cell: this.logic.players.get(id)!.card.target, points: res.points })
      this.scratchUntil.delete(id)
      this.setDeskLight(id, 0xfef08a, 0x22c55e, 1.55)
      const ch = this.stage.chars.get(id)
      if (ch) {
        ch.setAnimation('victory', 1.15)
        const pos = ch.root.position
        this.particles.spawnConfetti(pos.x, 2.5, pos.z + 0.4, 34)
        this.particles.spawnSparks(pos.x, 2.0, pos.z + 0.6, 0xfacc15, 14)
      }
      this.ctx.audio.success()
      this.ctx.audio.score()
      this.sendTo(id, {
        prompt: `✅ 找到了！第 ${res.rank} 個 +${res.points}`,
        score: `總分 ${this.logic.players.get(id)!.total}`,
        locked: true,
      })
    } else if (res.result === 'wrong') {
      this.flash.set(id, { at: this.now, ok: false, cell: res.cell })
      this.scratchUntil.delete(id)
      this.hitUntil.set(id, this.now + 0.45)
      this.setDeskLight(id, 0xfca5a5, 0xef4444, 1.35)
      this.ctx.audio.fail()
      this.sendTo(id, { prompt: `❌ 不是這格！鎖定 ${WRONG_LOCK} 秒`, locked: true })
      this.ctx.after(WRONG_LOCK, () => {
        if (this.destroyed || this.podiumStartAt !== null) return
        if (this.logic.round !== round || this.logic.phase !== 'playing' || this.logic.hasFound(id)) return
        const player = this.ctx.player(id)
        if (player) this.resetDeskLight(id, player.hex)
        this.sendTo(id, { prompt: `繼續刮！找出 ${this.logic.theme.target}`, locked: false })
      })
    }
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.pending.clear()
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 刮刮樂結束！看頒獎典禮！', locked: true })

    const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
    this.podium.placeCharacters(ranks, this.stage.chars, this.particles)
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.stage.updateAmbient(safeDt, now)
      this.decor.update(now)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.stage.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      this.engine.render()
      this.renderHud()
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
      return
    }

    if (this.started) {
      const ev = this.logic.advance(now)
      if (ev === 'reveal') {
        this.ctx.audio.tick()
        this.logic.players.forEach((s, id) => {
          if (s.foundRank === null) {
            this.setDeskLight(id, 0x94a3b8, 0x64748b, 0.25)
            this.sendTo(id, { prompt: `時間到！答案在大螢幕`, locked: true })
          }
        })
      } else if (ev === 'next') {
        this.flash.clear()
        this.scratchUntil.clear()
        this.hitUntil.clear()
        this.announce()
      } else if (ev === 'over') {
        this.enterPodium(now)
        this.engine.render()
        this.renderHud()
        return
      }

      // 派送排隊中的手機狀態
      this.pending.forEach((state, id) => {
        if (now - (this.lastSent.get(id) ?? -9) >= 0.3) {
          this.pending.delete(id)
          this.lastSent.set(id, now)
          this.ctx.sendToPlayers(state, [id])
        }
      })

      // 更新 3D 動物角色動畫
      this.ctx.players.forEach((p) => {
        const s = this.logic.players.get(p.id)!
        const ch = this.stage.chars.get(p.id)
        if (!ch) return

        if (s.foundRank !== null) {
          ch.setAnimation('victory', 1.15)
        } else if (this.logic.phase === 'reveal') {
          ch.setAnimation('lose', 1)
        } else if (this.logic.isLocked(p.id, now)) {
          const hitEnd = this.hitUntil.get(p.id) ?? 0
          ch.setAnimation(now < hitEnd ? 'hit' : 'lose', 1.1)
        } else if ((this.scratchUntil.get(p.id) ?? 0) > now) {
          ch.setAnimation('swing', 1.55)
        } else {
          ch.setAnimation('idle', 1)
        }
        ch.update(safeDt)
      })

      // 更新舞台彩燈、嘉年華裝飾、粒子與微幅呼吸鏡頭
      this.stage.updateAmbient(safeDt, now)
      this.decor.update(now)
      this.particles.update(safeDt)

      const baseZ = this.stageCamZ()
      const desiredPos = new THREE.Vector3(
        Math.sin(now * 0.45) * 0.28,
        4.75 + Math.cos(now * 0.6) * 0.08,
        baseZ,
      )
      this.camPos.lerp(desiredPos, Math.min(1, safeDt * 5))
      this.engine.camera.position.copy(this.camPos)
      this.engine.camera.lookAt(this.camLook)
    } else {
      this.stage.updateAmbient(0, 0)
      this.decor.update(0)
      this.stage.chars.forEach((ch) => ch.update(0))
    }

    this.renderScreen()
    this.engine.render()
    this.renderHud()
    this.syncPhoneVisual()
  }

  /** 將本輪目標、1～8 人銀漆刮刮卡、硬幣游標與進度條繪製到中央 3D LED 大螢幕（1280×720） */
  private renderScreen() {
    const g = this.stage.screenCtx
    if (!g) return
    const W = this.stage.screenCanvas.width
    const H = this.stage.screenCanvas.height
    const L = this.logic

    // 嘉年華暖金粉漸層背景
    const bg = g.createLinearGradient(0, 0, 0, H)
    bg.addColorStop(0, '#fff3bf')
    bg.addColorStop(0.55, '#ffd8a8')
    bg.addColorStop(1, '#ff9fb2')
    g.fillStyle = bg
    g.fillRect(0, 0, W, H)

    // 頂部嘉年華題目橫幅
    draw.roundRect(g, 18, 12, W - 36, 78, 22, 'rgba(91, 18, 56, 0.9)', '#facc15', 4)

    const t = L.theme
    const roundText = `第 ${Math.min(L.round + 1, this.logic.rounds)}/${this.logic.rounds} 張`
    draw.roundRect(g, 32, 24, 174, 54, 16, '#be123c', '#fde047', 2.5)
    draw.text(g, roundText, 119, 52, 26, '#ffffff')

    if (!this.started) {
      draw.text(g, `🎫 嘉年華刮刮樂！準備找出目標圖案`, W / 2 + 20, 52, 34, '#fde047')
    } else {
      draw.text(g, `刮開找出  ${t.target} ${t.name}！看到後點一下確認`, W / 2 - 12, 52, 33, '#ffffff')
      const left =
        L.phase === 'playing'
          ? ROUND_TIME - (this.now - L.phaseStart)
          : REVEAL_TIME - (this.now - L.phaseStart)
      const badgeColor = L.phase === 'playing' ? (left <= 2 ? '#e11d48' : '#2563eb') : '#16a34a'
      const badgeText =
        L.phase === 'playing'
          ? `⏱ ${Math.max(0, Math.ceil(realSeconds(left, this.ctx.timeScale)))}s`
          : L.phase === 'reveal'
            ? '✨ 揭曉'
            : '結束'
      draw.roundRect(g, W - 188, 24, 156, 54, 16, badgeColor, '#fde047', 2.5)
      draw.text(g, badgeText, W - 110, 52, 28, '#ffffff')
    }

    // 1～8 人刮刮卡格網
    const cells = screenGrid(this.ctx.players.length, 102, H - 14, W, 22)
    const reveal = L.phase !== 'playing'

    this.ctx.players.forEach((p, i) => {
      const cell = cells[i]
      const s = L.players.get(p.id)!
      const headH = Math.min(42, Math.max(30, cell.h * 0.14))
      const progH = 12
      const size = Math.min(cell.w - 20, cell.h - headH - progH - 18)
      const x = cell.cx - size / 2
      const y = cell.y + headH + 6
      const pct = reveal ? 1 : cardProgress(s.card.mask)

      // 玩家頭像、名字、分數（只縮／截名字，分數一定完整）
      const r = headH * 0.38
      const headFont = Math.min(22, headH * 0.56)
      const scoreText = `${s.total}分`
      const scoreW = draw.canvasMeasure(g, 800)(scoreText, headFont)
      const nameMaxW = Math.max(40, size - (r * 2 + 8) - scoreW - 10)
      draw.avatar(g, p, x + r, cell.y + headH / 2, r)
      draw.text(g, p.name, x + r * 2 + 8, cell.y + headH / 2, headFont, '#4a102a', 'left', 800, nameMaxW)
      draw.text(g, scoreText, x + size, cell.y + headH / 2, headFont, '#7a1f3d', 'right', 800)

      // 卡片彩色外框與底板
      draw.roundRect(g, x - 6, y - 6, size + 12, size + 12, 16, p.hex)
      draw.roundRect(g, x, y, size, size, 12, '#fffaf0')

      const cs = size / 3
      g.save()
      g.beginPath()
      g.roundRect(x, y, size, size, 12)
      g.clip()

      // 3×3 格子與圖案
      for (let k = 0; k < 9; k++) {
        const cx = x + (k % 3) * cs
        const cy = y + Math.floor(k / 3) * cs
        g.fillStyle = (k + Math.floor(k / 3)) % 2 ? '#fff1c9' : '#fffaf0'
        g.fillRect(cx, cy, cs, cs)
        g.font = `${Math.round(cs * 0.6)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.fillText(s.card.cells[k], cx + cs / 2, cy + cs / 2 + cs * 0.04)
      }

      // 銀漆刮刮層（合併連續區段高效繪製）
      if (!reveal) {
        const grad = g.createLinearGradient(x, y, x + size, y + size)
        grad.addColorStop(0, '#e2e8f0')
        grad.addColorStop(0.35, '#cbd5e1')
        grad.addColorStop(0.55, '#94a3b8')
        grad.addColorStop(0.8, '#cbd5e1')
        grad.addColorStop(1, '#e2e8f0')
        g.fillStyle = grad
        const u = size / MASK
        for (let my = 0; my < MASK; my++) {
          let run = -1
          for (let mx = 0; mx <= MASK; mx++) {
            const covered = mx < MASK && s.card.mask[my * MASK + mx] === 1
            if (covered && run < 0) run = mx
            if (!covered && run >= 0) {
              g.fillRect(x + run * u, y + my * u, (mx - run) * u + 0.7, u + 0.7)
              run = -1
            }
          }
        }
      }
      g.restore()

      // 格線
      g.strokeStyle = 'rgba(122,31,61,0.28)'
      g.lineWidth = 2
      for (let k = 1; k < 3; k++) {
        g.beginPath()
        g.moveTo(x + k * cs, y)
        g.lineTo(x + k * cs, y + size)
        g.moveTo(x, y + k * cs)
        g.lineTo(x + size, y + k * cs)
        g.stroke()
      }

      // 金色硬幣游標（刮卡位置）
      if (s.last && !reveal) {
        const coinX = x + s.last.x * size
        const coinY = y + s.last.y * size
        const coinR = Math.max(9, size * 0.065)
        g.save()
        // 玩家代表色外圈
        g.beginPath()
        g.arc(coinX, coinY, coinR + 3, 0, Math.PI * 2)
        g.fillStyle = p.hex
        g.fill()
        // 金幣本體
        g.beginPath()
        g.arc(coinX, coinY, coinR, 0, Math.PI * 2)
        g.fillStyle = '#facc15'
        g.fill()
        g.lineWidth = 2
        g.strokeStyle = '#fef9c3'
        g.stroke()
        // 硬幣符號
        g.fillStyle = '#92400e'
        g.font = `900 ${Math.round(coinR * 1.15)}px system-ui, sans-serif`
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.fillText('★', coinX, coinY + 1)
        g.restore()
      }

      // 答案高亮 / 錯誤警示 / 鎖定遮罩
      const f = this.flash.get(p.id)
      if (reveal || s.foundRank !== null) {
        const tc = s.card.target
        draw.roundRect(g, x + (tc % 3) * cs + 3, y + Math.floor(tc / 3) * cs + 3, cs - 6, cs - 6, 10, undefined, '#16a34a', 6)
      }
      if (f && !f.ok && this.now - f.at < WRONG_LOCK) {
        draw.roundRect(
          g,
          x + (f.cell % 3) * cs + 3,
          y + Math.floor(f.cell / 3) * cs + 3,
          cs - 6,
          cs - 6,
          10,
          'rgba(239,68,68,0.35)',
          '#dc2626',
          6,
        )
      }
      if (L.isLocked(p.id, this.now) && !reveal) {
        draw.roundRect(g, x, y, size, size, 12, 'rgba(120, 0, 20, 0.34)')
        draw.text(g, `🔒 ${Math.ceil(realSeconds(s.lockUntil - this.now, this.ctx.timeScale))}`, cell.cx, y + size / 2, size * 0.2, '#ffffff')
      }
      if (s.foundRank !== null) {
        const since = f?.ok ? this.now - f.at : 9
        const pop = since < 0.3 ? 1 + (0.3 - since) * 0.9 : 1
        draw.roundRect(g, cell.cx - size * 0.36, y + size - size * 0.22, size * 0.72, size * 0.18, size * 0.09, '#16a34a', '#fde047', 2.5)
        draw.text(g, `第 ${s.foundRank} 名 +${f?.points ?? ''}`, cell.cx, y + size - size * 0.13, size * 0.088 * pop, '#ffffff')
      }

      // 卡片底部刮開進度條
      const barY = y + size + 8
      draw.roundRect(g, x, barY, size, 8, 4, 'rgba(74, 16, 42, 0.22)')
      if (pct > 0.01) {
        const barColor = s.foundRank !== null ? '#22c55e' : p.hex
        draw.roundRect(g, x, barY, Math.max(8, size * pct), 8, 4, barColor)
      }
    })

    this.stage.screenTex.needsUpdate = true
  }

  /** 透明 2D HUD 疊加層（頂部計時條 + 底部精簡排名膠囊 / 頒獎典禮 HUD） */
  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '刮刮樂嘉年華頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 頂部總倒數條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 左上與右上輕量嘉年華回合提示膠囊（不遮中央 3D LED 大螢幕）
    const L = this.logic
    draw.roundRect(g, 36, 20, 260, 52, 26, 'rgba(15, 23, 42, 0.78)', '#facc15', 3)
    draw.text(g, `🎫 第 ${Math.min(L.round + 1, this.logic.rounds)} / ${this.logic.rounds} 張`, 166, 47, 26, '#fde047')

    const t = L.theme
    const right = draw.safeRight(20, 72)
    draw.roundRect(g, right - 284, 20, 284, 52, 26, 'rgba(15, 23, 42, 0.78)', '#f472b6', 3)
    draw.text(g, `目標：${t.target} ${t.name}`, right - 142, 47, 25, '#ffffff')

    // 底部即時排名膠囊條（2～8 人緊湊防重疊）：膠囊只放得下短分數，「找到幾張」留給頒獎台的完整排名
    three.drawHudRankBar(g, this.ctx.players, three.rankByScores(this.ctx.players, this.logic.scores()), width, height)
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    if (this.started && this.podiumStartAt === null) {
      this.ctx.audio.resumeBgm()
    }
  }

  onPlayerDisconnected(playerId: string) {
    this.logic.release(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.rejoin(playerId)
    this.syncPhoneVisual([playerId])
  }

  getResult() {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {
    this.destroyed = true
    this.ctx.audio.stopBgm()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '043-scratch-card',
  thumbnail: '🎫',
  instructions: [
    '大螢幕上每人一張刮刮卡，手機上拖曳就能刮開自己那張',
    '刮到題目要的圖案後，在手機同一個位置「點一下」確認',
    `點對依先後得 100 / 80 / 65…分，點錯鎖 ${WRONG_LOCK} 秒；5（預設） 張總分最高者勝`,
  ],
  controller: { type: 'touchpad', mode: 'free' },
  scoring: { unit: '分' },
  create: (ctx) => new ScratchCard(ctx),
})
