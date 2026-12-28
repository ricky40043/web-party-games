import { realSeconds } from '@/sdk/time-scale'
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
  cellLabel,
  COLS,
  REVEAL_TIME,
  ROUND_TIME,
  ROUNDS,
  ROWS,
  SpotLogic,
  WRONG_LOCK,
  COLORS,
  type Cell,
} from './logic'
import {
  buildGalleryShowDecor,
  renderSpotLedScreen,
  type FindPopFx,
  type GalleryDecorRefs,
  type WrongMarkFx,
} from './scene3d'

const PODIUM_SEC = 5.5

class SpotDifference implements MiniGame {
  private phoneVisual?: PhoneVisualSync
  private syncPhoneVisual(targets?: string[]) {
    if (!this.started || this.podiumStartAt !== null) return
    ;(this.phoneVisual ??= new PhoneVisualSync(this.ctx)).update(this.now, id => this.buildPhoneVisual(id), targets)
  }
  private buildPhoneVisual(_id: string): PhoneVisual | null {
    if(this.logic.phase!=='playing')return null
const shapes:Record<string,string>={circle:'●',square:'■',triangle:'▲',star:'★',heart:'♥',diamond:'◆',arrow:'↑',moon:'☾',none:''}
const cells=(arr:Cell[])=>arr.map(c=>({text:shapes[c.shape].repeat(c.count),ink:COLORS[c.color],rotation:c.rot*90,color:'#f1f5f9'}))
return {kind:'grid',title:'上方參考圖｜點選下方不同的一格',rows:ROWS,cols:COLS,cells:cells(this.logic.puzzle.right),comparison:cells(this.logic.puzzle.left)}
  }
  private logic!: SpotLogic
  private engine!: three.PartyThreeEngine
  private stage!: three.ShowStageRefs
  private decor!: GalleryDecorRefs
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

  private findFx: FindPopFx[] = []
  private wrongFx: WrongMarkFx[] = []
  private hitUntil = new Map<string, number>()

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private baseCamZ = 15.0

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new SpotLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
      this.ctx.options?.rounds ?? ROUNDS,
    )

    // 1. 建立 Three.js Low Poly 3D 美術畫廊舞台引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x1e1650,
      skyBottom: 0x4338ca,
      fogColor: 0x241b5c,
      fogNear: 55,
      fogFar: 170,
      fov: 44,
    })

    // 2. 建立 3D 綜藝對決舞台（1～8 隻動物 + 彩色發光操作台 + 16:9 巨型 LED 大螢幕）
    this.stage = three.buildShowStage(this.ctx.players, { buzzers: true,
      floorColor: 0x2a1f5d,
      wallColor: 0x1b1442,
      screenW: 14.4,
      screenH: 8.0,
    })
    this.engine.scene.add(this.stage.root)

    // 3. 兩側專屬「畫廊找碴秀」Low Poly 3D 裝飾（木畫架、調色盤、巨型放大鏡、氣球柱）
    this.decor = buildGalleryShowDecor()
    this.stage.root.add(this.decor.group)

    // 4. 賽後 3D 頒獎台（置於偏遠區域，賽後平滑切換鏡頭）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 5. 3D 粒子系統（答對星光火花、彩紙、頒獎慶祝）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 6. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 依人數動態縮放鏡頭距離，確保 1～8 人與 LED 大螢幕完整清晰入鏡
    const n = this.ctx.players.length
    this.baseCamZ = n <= 4 ? 14.9 : n <= 6 ? 15.6 : 16.4
    this.camPos.set(0, 7.6, this.baseCamZ + 2.4)
    this.camLook.set(0, 4.1, -1.8)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    this.updateLedScreen(0)

    // 賽前預覽動畫（倒數期間動物呼吸、放大鏡擺動、調色盤浮動與柔和運鏡）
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

  start() {
    this.started = true
    this.ctx.audio.startBgm(124)
    this.logic.phaseStart = this.now
    this.resetStageForRound()
    this.announceRound()
  }

  private announceRound() {
    this.ctx.sendToPlayers({
      prompt: `第 ${this.logic.round + 1} / ${this.logic.rounds} 題：右圖哪一格不一樣？`,
      locked: false,
      rows: ROWS,
      cols: COLS,
    })
    this.ctx.audio.whoosh()
  }

  private resetStageForRound() {
    this.findFx = []
    this.wrongFx = []
    this.hitUntil.clear()
    this.ctx.players.forEach((p) => {
      const ch = this.stage.chars.get(p.id)
      ch?.setAnimation('idle', 1)
      this.setDeskLight(p.id, 0xffffff, p.hex, 0.45)
    })
  }

  private setDeskLight(id: string, colorHex: number, emissive: string | number, intensity: number) {
    const light = this.stage.deskLights.get(id)
    if (!light) return
    light.color.setHex(colorHex)
    if (typeof emissive === 'string') light.emissive.set(emissive)
    else light.emissive.setHex(emissive)
    light.emissiveIntensity = intensity
  }

  onPlayerInput(input: PlayerInput) {
    if (this.podiumStartAt !== null || this.done) return
    if (input.inputType !== 'tap') return
    const id = input.playerId
    const cell = Number(input.inputData?.cell)
    const round = this.logic.round
    const res = this.logic.tap(id, cell, this.ctx.inputTime(input), this.now)
    if (res.result === 'ignored') return

    const player = this.ctx.players.find((p) => p.id === id)
    const ch = this.stage.chars.get(id)

    if (res.result === 'correct') {
      const pts = SpotLogic.pointsFor(res.rank)
      this.findFx.push({
        playerId: id,
        hex: player?.hex ?? '#4ade80',
        at: this.now,
        points: pts,
        rank: res.rank,
      })
      this.hitUntil.delete(id)

      this.ctx.audio.success()
      this.ctx.audio.score()
      this.ctx.sendToPlayers(
        { prompt: `✅ 答對！第 ${res.rank} 個找到，等其他人…`, locked: true, score: `${this.logic.total(id)} 分` },
        [id],
      )

      // 3D 動物慶祝跳躍 + 操作台亮綠燈 + 彩紙與星光火花
      this.setDeskLight(id, 0x86efac, 0x22c55e, 1.65)
      if (ch) {
        ch.setAnimation(res.rank === 1 ? 'victory' : 'jump', 1.15)
        const pos = ch.root.position
        const sparkColor = player ? new THREE.Color(player.hex).getHex() : 0xfacc15
        this.particles.spawnSparks(pos.x, 2.25, pos.z, sparkColor, 14)
        this.particles.spawnConfetti(pos.x, 2.75, pos.z, res.rank === 1 ? 26 : 16)
      }
      return
    }

    // 點錯：短暫閃紅叉 + 動物 hit 搖頭 + 操作台紅燈
    this.wrongFx.push({ playerId: id, cell, at: this.now })
    this.hitUntil.set(id, this.now + 0.72)

    this.ctx.audio.fail()
    this.ctx.sendToPlayers({ prompt: `❌ ${cellLabel(cell)} 不對，鎖定 ${realSeconds(WRONG_LOCK, this.ctx.timeScale)} 秒`, locked: true }, [id])

    this.setDeskLight(id, 0xfca5a5, 0xef4444, 1.55)
    ch?.setAnimation('hit', 1.15)

    this.ctx.after(WRONG_LOCK, () => {
      // 還在同一題、還沒答對、還沒公布答案才解鎖
      if (this.logic.round !== round || this.logic.phase !== 'playing' || this.logic.hasFound(id)) return
      this.ctx.sendToPlayers({ prompt: '再找找看！', locked: false }, [id])
      if (player) this.setDeskLight(id, 0xffffff, player.hex, 0.45)
      this.stage.chars.get(id)?.setAnimation('idle', 1)
    })
  }

  private applyRevealReactions() {
    const L = this.logic
    this.ctx.players.forEach((p) => {
      const ch = this.stage.chars.get(p.id)
      if (L.hasFound(p.id)) {
        this.setDeskLight(p.id, 0x86efac, 0x22c55e, 1.5)
        ch?.setAnimation('victory', 1.08)
      } else {
        this.setDeskLight(p.id, 0xfca5a5, 0xef4444, 0.9)
        ch?.setAnimation('lose', 1)
      }
    })
  }

  private enterPodium(now: number) {
    if (this.podiumStartAt !== null || this.done) return
    this.podiumStartAt = now
    this.hitUntil.clear()
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()

    const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
    this.podium.placeCharacters(ranks, this.stage.chars, this.particles)
  }

  update(dt: number, now: number) {
    this.now = now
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
    if (ev === 'reveal') {
      this.ctx.audio.tick()
      this.ctx.sendToPlayers({ prompt: `答案是 ${cellLabel(L.puzzle.answer)}！`, locked: true })
      this.applyRevealReactions()
    } else if (ev === 'next') {
      this.resetStageForRound()
      this.announceRound()
    } else if (ev === 'over') {
      this.ctx.sendToPlayers({ prompt: '🏆 結束！看大螢幕頒獎典禮！', locked: true })
      this.enterPodium(now)
      this.engine.render()
      this.renderHud()
      return
    }

    // 點錯的短暫 hit 動作結束後，若還在鎖定中改為 lose 垂頭，已解鎖則回復 idle
    if (L.phase === 'playing') {
      this.hitUntil.forEach((until, id) => {
        if (now < until) return
        this.hitUntil.delete(id)
        if (L.hasFound(id)) return
        const ch = this.stage.chars.get(id)
        if (L.isLocked(id, now)) {
          ch?.setAnimation('lose', 1)
          this.setDeskLight(id, 0xfca5a5, 0xdc2626, 0.85)
        } else {
          const player = this.ctx.players.find((p) => p.id === id)
          ch?.setAnimation('idle', 1)
          if (player) this.setDeskLight(id, 0xffffff, player.hex, 0.45)
        }
      })
    }

    // 清理已過期的點錯紅叉特效
    if (this.wrongFx.length > 0) {
      this.wrongFx = this.wrongFx.filter((w) => now - w.at <= 0.85)
    }

    this.stage.updateAmbient(safeDt, now)
    this.decor.update(safeDt, now)
    this.stage.chars.forEach((ch) => ch.update(safeDt))
    this.particles.update(safeDt)
    this.updateStageCamera(safeDt, now, false)
    this.updateLedScreen(now)

    this.engine.render()
    this.renderHud()
    this.syncPhoneVisual()
  }

  private updateStageCamera(dt: number, t: number, isPreview: boolean) {
    const swayX = isPreview ? Math.sin(t * 0.65) * 1.1 : Math.sin(t * 0.4) * 0.35
    const zoomAdjust = this.logic.phase === 'reveal' ? -0.55 : isPreview ? 0.85 : 0
    const desiredPos = new THREE.Vector3(swayX, 4.95, this.baseCamZ + zoomAdjust)
    const desiredLook = new THREE.Vector3(swayX * 0.2, 4.05, -1.8)

    const k = Math.min(1, dt * 4.5 + (dt === 0 ? 1 : 0))
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private updateLedScreen(ambientTime: number) {
    const L = this.logic
    const sincePhase = Math.max(0, this.now - L.phaseStart)
    const timeLeft = L.phase === 'playing' ? Math.max(0, ROUND_TIME - sincePhase) : Math.max(0, REVEAL_TIME - sincePhase)

    renderSpotLedScreen(this.stage.screenCtx, {
      started: this.started,
      phase: L.phase,
      round: L.round,
      totalRounds: this.logic.rounds,
      puzzle: L.puzzle,
      timeLeft: realSeconds(timeLeft, this.ctx.timeScale),
      roundTime: realSeconds(ROUND_TIME, this.ctx.timeScale),
      now: this.now,
      ambientTime,
      players: this.ctx.players,
      finds: L.finds[Math.min(L.round, this.logic.rounds - 1)] ?? [],
      findFx: this.findFx,
      wrongFx: this.wrongFx,
      hasFound: (id) => L.hasFound(id),
      isLocked: (id) => L.isLocked(id, this.now),
      totalScore: (id) => L.total(id),
    })
    if (this.stage.screenCtx) {
      this.stage.screenTex.needsUpdate = true
    }
  }

  private buildHudRanks(): three.RankItem[] {
    const L = this.logic
    const scores = L.scores()
    const stats: Record<string, string> = {}

    this.ctx.players.forEach((p) => {
      const total = scores[p.id] ?? 0
      const mark = L.hasFound(p.id)
        ? '✅'
        : L.isLocked(p.id, this.now)
          ? '🔒'
          : L.phase === 'playing'
            ? '🔍'
            : '💤'
      stats[p.id] = `${total}分 ${mark}`
    })
    return three.rankByScores(this.ctx.players, scores, stats)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null || this.done) {
      const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
      three.drawPodiumHud(g, '找不同頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 頂部總時間條
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

    // 左上題號膠囊（放在 y = 86 避開主持人頂部工具列）
    const L = this.logic
    const num = Math.min(L.round + 1, this.logic.rounds)
    draw.roundRect(g, 36, 86, 250, 48, 24, 'rgba(15, 23, 42, 0.82)', '#facc15', 3)
    draw.text(
      g,
      !this.started ? '🔍 準備中…' : `🔍 第 ${num} / ${this.logic.rounds} 題`,
      161,
      111,
      24,
      '#fde047',
      'center',
      900,
    )

    // 右上本題狀態膠囊（同樣放在 y = 86）
    const phaseLeft =
      L.phase === 'playing' ? ROUND_TIME - (this.now - L.phaseStart) : REVEAL_TIME - (this.now - L.phaseStart)
    const rightText = !this.started
      ? '🎨 畫廊開場'
      : L.phase === 'reveal'
        ? `✨ 答案：${cellLabel(L.puzzle.answer)}`
        : `⏱ 本題剩 ${Math.max(0, Math.ceil(realSeconds(phaseLeft, this.ctx.timeScale)))} 秒`
    const rightBorder = L.phase === 'reveal' ? '#fb7185' : phaseLeft < 3 && this.started ? '#f87171' : '#38bdf8'
    draw.roundRect(g, width - 296, 86, 260, 48, 24, 'rgba(15, 23, 42, 0.82)', rightBorder, 3)
    draw.text(g, rightText, width - 166, 111, 24, L.phase === 'reveal' ? '#fda4af' : '#ffffff', 'center', 900)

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
    // 離線的人不擋「全員答對」提前公布
    this.logic.connected.delete(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.connected.add(playerId)
    if (this.podiumStartAt !== null || this.done) {
      this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！看大螢幕頒獎典禮！', locked: true }, [playerId])
      return
    }
    const L = this.logic
    const locked = L.phase !== 'playing' || L.hasFound(playerId) || L.isLocked(playerId, this.now)
    this.ctx.sendToPlayers({ prompt: `第 ${L.round + 1} / ${this.logic.rounds} 題：右圖哪一格不一樣？`, locked, rows: ROWS, cols: COLS }, [playerId])
    this.syncPhoneVisual([playerId])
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
  gameId: '009-spot-difference',
  thumbnail: '🔍',
  instructions: [
    '大螢幕有左右兩張圖，右圖恰好有一格不一樣',
    '在手機上點那一格的座標（例如 B4），越早答對分數越高',
    `點錯會被鎖 ${WRONG_LOCK} 秒；共 5（預設） 題，每題 ${ROUND_TIME} 秒`,
  ],
  controller: { type: 'touchpad', mode: 'grid', rows: ROWS, cols: COLS },
  scoring: { unit: '分' },
  create: (ctx) => new SpotDifference(ctx),
})
