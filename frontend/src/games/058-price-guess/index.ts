import { PhoneVisualSync, type PhoneVisual } from '@/sdk/phone-visual'
import * as THREE from 'three'
import {
  defineGame,
  draw,
  three,
  type Canvas2D,
  type GameContext,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import {
  CLOSEST_BONUS,
  formatPrice,
  priceToX,
  PriceGuessLogic,
  QUESTION_TIME,
  QUESTIONS,
  REVEAL_TIME,
} from './logic'
import { buildShoppingShowDecor, renderPriceLedScreen, type ShoppingDecorRefs } from './scene3d'

const PODIUM_SEC = 5.5

class PriceGuess implements MiniGame {
  private phoneVisual?: PhoneVisualSync
  private buildPhoneVisual(id: string): PhoneVisual | null {
    if (!this.started || this.logic.phase !== 'playing') return null
    const L=this.logic,guess=L.current(id)
    return {kind:'price',title:L.item.name,symbol:L.item.emoji,detail:L.item.desc,max:formatPrice(L.max),value:guess===null?'尚未選擇':formatPrice(guess),position:guess===null?0:priceToX(guess,L.max)}
  }
  private logic!: PriceGuessLogic
  private engine!: three.PartyThreeEngine
  private stage!: three.ShowStageRefs
  private decor!: ShoppingDecorRefs
  private podium!: three.PodiumRig
  private particles!: three.ParticleSystem
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0

  private podiumStartAt: number | null = null
  private done = false

  private status = new Map<string, string>()
  private lastSent = new Map<string, number>()
  private swingUntil = new Map<string, number>()

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private baseCamZ = 15.0

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new PriceGuessLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
      undefined,
      this.ctx.options?.questionCount ?? QUESTIONS,
    )

    // 1. 建立 Three.js Low Poly 3D 電視購物攝影棚引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x1e1042,
      skyBottom: 0x4c1d95,
      fogColor: 0x24124d,
      fogNear: 55,
      fogFar: 170,
      fov: 44,
    })

    // 2. 建立 3D 綜藝猜價舞台（1～8 隻動物 + 彩色搶答台 + 16:9 巨型 LED 大螢幕）
    this.stage = three.buildShowStage(this.ctx.players, { buzzers: true,
      floorColor: 0x3b1764,
      wallColor: 0x240f47,
      screenW: 14.2,
      screenH: 7.8,
    })
    this.engine.scene.add(this.stage.root)
    // 大螢幕的猜價卡就在每個人正上方，寫著同一個名字；名牌會蓋住卡片上的誤差與得分
    this.stage.chars.forEach((ch) => ch.setLabelVisible(false))

    // 3. 兩側專屬「電視購物 / 猜價秀」Low Poly 3D 裝飾（禮物盒、金幣柱、旋轉轉盤、氣球柱）
    this.decor = buildShoppingShowDecor()
    this.stage.root.add(this.decor.group)

    // 4. 賽後 3D 頒獎台（置於偏遠區域，賽後切換運鏡至此）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 5. 3D 粒子系統（鎖定星光、答對金幣火花、頒獎彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 6. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 依人數動態調整鏡頭距離，確保 1～8 人與 LED 大螢幕完整清晰入鏡
    const n = this.ctx.players.length
    this.baseCamZ = n <= 4 ? 14.8 : n <= 6 ? 15.5 : 16.3
    this.camPos.set(0, 7.6, this.baseCamZ + 2.4)
    this.camLook.set(0, 4.0, -1.8)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    this.updateLedScreen(0)

    // 賽前預覽動畫（倒數期間動物呼吸、轉盤旋轉與柔和運鏡）
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.stage.updateAmbient(dt, this.preTime)
      this.decor.update(dt, this.preTime)
      this.stage.chars.forEach((ch) => ch.update(dt))
      this.updateStageCamera(dt, this.preTime, true)
      this.updateLedScreen(this.preTime)
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  private roundPrompt() {
    const L = this.logic
    return `第 ${L.round + 1} / ${this.logic.questionCount} 題：${L.item.emoji} ${L.item.name} 多少錢？左右拖曳選價格（最右 ${formatPrice(L.max)}），放開就鎖定`
  }

  start() {
    this.started = true
    this.ctx.audio.startBgm(128)
    this.logic.phaseStart = this.now
    this.resetStageForRound()
    this.announce()
  }

  private announce(targets?: string[]) {
    this.ctx.sendToPlayers({ prompt: this.roundPrompt(), locked: false, score: '手指按著左右拖曳' }, targets)
    if (!targets) this.ctx.audio.whoosh()
  }

  private resetStageForRound() {
    this.swingUntil.clear()
    this.ctx.players.forEach((p) => {
      const ch = this.stage.chars.get(p.id)
      ch?.setAnimation('idle', 1)
      const light = this.stage.deskLights.get(p.id)
      if (light) {
        light.color.setHex(0xffffff)
        light.emissive.set(p.hex)
        light.emissiveIntensity = 0.45
      }
    })
  }

  /** 輸入發生當下的遊戲時間（扣掉網路延遲） */
  private inputGameTime(input: PlayerInput) {
    const lag = Math.max(0, this.ctx.now() - this.ctx.inputTime(input)) / 1000
    return Math.max(0, this.ctx.gameTime() - lag)
  }

  onPlayerInput(input: PlayerInput) {
    if (this.podiumStartAt !== null || this.done) return
    const id = input.playerId
    const d = input.inputData ?? {}
    const x = Number(d.x)
    const at = this.inputGameTime(input)
    const L = this.logic
    let res
    if (input.inputType === 'tap') res = L.tap(id, x, at)
    else if (input.inputType === 'drag') res = L.drag(id, x, Number(d.down) === 1, at)
    else return

    if (res === 'move') {
      this.status.set(id, `你的價格：${formatPrice(L.current(id)!)}（放開鎖定）`)
      const light = this.stage.deskLights.get(id)
      if (light) {
        light.color.setHex(0xfef08a)
        light.emissive.setHex(0xf59e0b)
        light.emissiveIntensity = 0.85
      }
    } else if (res === 'lock') {
      this.status.delete(id)
      this.ctx.audio.beep(880, 0.08, 'triangle', 0.2)
      this.ctx.sendToPlayers(
        {
          prompt: `🔒 已鎖定 ${formatPrice(L.current(id)!)}，等公布答案…`,
          locked: true,
          score: `🔒 ${formatPrice(L.current(id)!)}`,
        },
        [id],
      )
      this.lastSent.set(id, this.now)

      // 3D 互動：搶答台亮青白燈 + 動物 swing + 星光火花
      const light = this.stage.deskLights.get(id)
      if (light) {
        light.color.setHex(0xe0f2fe)
        light.emissive.setHex(0x38bdf8)
        light.emissiveIntensity = 1.35
      }
      const ch = this.stage.chars.get(id)
      if (ch) {
        ch.setAnimation('swing', 1.25)
        this.swingUntil.set(id, this.now + 0.65)
        const pos = ch.root.position
        this.particles.spawnSparks(pos.x, 1.45, pos.z + 0.95, 0x7dd3fc, 10)
      }
    }
  }

  private applyRevealReactions(round: number) {
    const L = this.logic
    const ans = L.answers[round]
    let anyHigh = false

    this.ctx.players.forEach((p) => {
      const a = ans.get(p.id)
      const ch = this.stage.chars.get(p.id)
      const light = this.stage.deskLights.get(p.id)

      if (a && (a.bonus > 0 || a.points >= 70)) {
        anyHigh = true
        const isBest = a.bonus > 0
        if (light) {
          light.color.setHex(isBest ? 0xfef08a : 0x86efac)
          light.emissive.setHex(isBest ? 0xfacc15 : 0x22c55e)
          light.emissiveIntensity = isBest ? 1.7 : 1.45
        }
        ch?.setAnimation('victory', isBest ? 1.2 : 1.05)
        if (ch) {
          const pos = ch.root.position
          this.particles.spawnSparks(pos.x, 2.25, pos.z, 0xfacc15, isBest ? 18 : 10)
          this.particles.spawnConfetti(pos.x, 2.7, pos.z, isBest ? 24 : 12)
        }
      } else if (!a || a.points < 40) {
        if (light) {
          light.color.setHex(0xfca5a5)
          light.emissive.setHex(0xef4444)
          light.emissiveIntensity = 1.2
        }
        ch?.setAnimation('lose', 1)
      } else {
        if (light) {
          light.color.setHex(0xfde68a)
          light.emissive.setHex(0xf59e0b)
          light.emissiveIntensity = 0.85
        }
        ch?.setAnimation('idle', 1)
      }
    })

    if (anyHigh) {
      this.ctx.audio.success()
      this.ctx.audio.score()
    } else if (ans.size === 0) {
      this.ctx.audio.fail()
    } else {
      this.ctx.audio.success()
    }
  }

  private enterPodium(now: number) {
    if (this.podiumStartAt !== null || this.done) return
    this.podiumStartAt = now
    this.swingUntil.clear()
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()

    const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
    this.stage.chars.forEach((ch) => ch.setLabelVisible(true))
    this.podium.placeCharacters(ranks, this.stage.chars, this.particles)
  }

  update(dt: number, now: number) {
    this.now = now
    ;(this.phoneVisual ??= new PhoneVisualSync(this.ctx)).update(now,id=>this.buildPhoneVisual(id))
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.podiumStartAt !== null) {
      if (!this.done) {
        const elapsed = now - this.podiumStartAt
        this.stage.updateAmbient(safeDt, now)
        this.decor.update(safeDt, now)
        this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
        this.stage.chars.forEach((ch) => ch.update(safeDt))
        this.particles.update(safeDt)
        if (elapsed >= PODIUM_SEC) {
          this.done = true
          this.ctx.end()
        }
      }
      this.engine.render()
      this.renderHud()
      return
    }

    const L = this.logic
    const ev = L.advance(now)
    if (ev === 'reveal' || ev === 'over') {
      this.status.clear()
      const round = Math.min(L.round, L.items.length - 1)
      // 每人一則：參考價＋自己這題的得分
      this.ctx.players.forEach((p) => {
        const a = L.answers[round].get(p.id)
        const mine = a
          ? `你猜 ${formatPrice(a.guess)}，+${a.points + a.bonus} 分${a.bonus ? '（最接近！）' : ''}`
          : '這題沒有作答'
        this.ctx.sendToPlayers(
          {
            prompt: ev === 'over' ? '結束！看大螢幕' : `參考價 ${formatPrice(L.items[round].price)}`,
            locked: true,
            score: mine,
          },
          [p.id],
        )
        this.lastSent.set(p.id, now)
      })
      if (ev === 'reveal') {
        this.applyRevealReactions(round)
      } else {
        this.enterPodium(now)
      }
    } else if (ev === 'next') {
      this.resetStageForRound()
      this.announce()
    }

    // 節流更新手機拖曳中的價格提示
    this.status.forEach((text, id) => {
      if (now - (this.lastSent.get(id) ?? -1) < 0.3) return
      this.status.delete(id)
      this.lastSent.set(id, now)
      this.ctx.sendToPlayers({ score: text }, [id])
    })

    // 鎖定後的短暫 swing 動作結束後回復待命
    if (L.phase === 'playing') {
      this.swingUntil.forEach((until, id) => {
        if (now >= until) {
          this.swingUntil.delete(id)
          this.stage.chars.get(id)?.setAnimation('idle', 1)
        }
      })
    }

    this.stage.updateAmbient(safeDt, now)
    this.decor.update(safeDt, now)
    this.stage.chars.forEach((ch) => ch.update(safeDt))
    this.particles.update(safeDt)
    this.updateStageCamera(safeDt, now, false)
    this.updateLedScreen(now)

    this.engine.render()
    this.renderHud()
  }

  private updateStageCamera(dt: number, t: number, isPreview: boolean) {
    const swayX = isPreview ? Math.sin(t * 0.65) * 1.1 : Math.sin(t * 0.42) * 0.38
    const zoomAdjust = this.logic.phase === 'reveal' ? -0.55 : isPreview ? 0.85 : 0
    const desiredPos = new THREE.Vector3(swayX, 4.9, this.baseCamZ + zoomAdjust)
    const desiredLook = new THREE.Vector3(swayX * 0.2, 3.95, -1.8)

    const k = Math.min(1, dt * 4.5 + (dt === 0 ? 1 : 0))
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private updateLedScreen(ambientTime: number) {
    const L = this.logic
    const round = Math.min(L.round, L.items.length - 1)
    const sincePhase = Math.max(0, this.now - L.phaseStart)
    const timeLeft = L.phase === 'playing' ? Math.max(0, QUESTION_TIME - sincePhase) : Math.max(0, REVEAL_TIME - sincePhase)

    renderPriceLedScreen(this.stage.screenCtx, {
      started: this.started,
      phase: L.phase,
      round: L.round,
      totalRounds: this.logic.questionCount,
      item: L.item,
      maxPrice: L.max,
      timeLeft,
      questionTime: QUESTION_TIME,
      sincePhase,
      ambientTime,
      players: this.ctx.players,
      answers: L.answers[round],
      isLocked: (id) => L.isLocked(id),
      currentPrice: (id) => L.current(id),
      totals: L.totals,
    })
    if (this.stage.screenCtx) {
      this.stage.screenTex.needsUpdate = true
    }
  }

  private buildHudRanks(): three.RankItem[] {
    const L = this.logic
    const scores = L.scores()
    const round = Math.min(L.round, L.items.length - 1)
    const ans = L.answers[round]
    const stats: Record<string, string> = {}

    this.ctx.players.forEach((p) => {
      const total = scores[p.id] ?? 0
      if (L.phase === 'playing') {
        const mark = L.isLocked(p.id) ? '🔒' : L.current(p.id) !== null ? '👆' : '🤔'
        stats[p.id] = `${total}分 ${mark}`
      } else {
        const a = ans.get(p.id)
        const mark = !a ? '💤' : `+${a.points + a.bonus}${a.bonus ? '👑' : ''}`
        stats[p.id] = `${total}分 ${mark}`
      }
    })
    return three.rankByScores(this.ctx.players, scores, stats)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null || this.done) {
      const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
      three.drawPodiumHud(g, '價格猜猜頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 頂部總時間條
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

    // 左上題號膠囊（下移避開主持人左上角固定徽章）
    const num = Math.min(this.logic.round + 1, this.logic.questionCount)
    draw.roundRect(g, 36, 86, 250, 48, 24, 'rgba(15, 23, 42, 0.8)', '#facc15', 3)
    draw.text(
      g,
      !this.started ? '🏷️ 準備中…' : `🏷️ 第 ${num} / ${this.logic.questionCount} 題`,
      161,
      111,
      24,
      '#fde047',
      'center',
      900,
    )

    // 底部緊湊即時排名膠囊條（2～8 人不重疊、不遮擋 3D 舞台）
    three.drawHudRankBar(g, this.ctx.players, this.buildHudRanks(), width, height)
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    if (this.started && this.podiumStartAt === null && !this.done) {
      this.ctx.audio.resumeBgm()
    }
  }

  onPlayerDisconnected(playerId: string) {
    this.logic.connected.delete(playerId)
    this.logic.release(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.connected.add(playerId)
    if (this.podiumStartAt !== null || this.done) {
      this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！看大螢幕頒獎典禮！', locked: true }, [playerId])
      return
    }
    if (this.logic.phase === 'playing' && !this.logic.isLocked(playerId)) this.announce([playerId])
    else this.ctx.sendToPlayers({ prompt: '等下一題…', locked: true }, [playerId])
  }

  getResult() {
    if (!this.done) return null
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
  gameId: '058-price-guess',
  thumbnail: '🏷️',
  instructions: [
    '大螢幕出現一樣生活用品，猜猜它在台灣大概賣多少錢',
    '手機整個觸控板就是滑桿：手指按著左右拖曳選價格（越右越貴），放開就鎖定',
    `誤差越小分數越高，最接近的人再 +${CLOSEST_BONUS}；共 ${QUESTIONS}（預設） 題，每題 ${QUESTION_TIME} 秒`,
  ],
  controller: { type: 'touchpad', mode: 'free' },
  scoring: { unit: '分' },
  create: (ctx) => new PriceGuess(ctx),
})
