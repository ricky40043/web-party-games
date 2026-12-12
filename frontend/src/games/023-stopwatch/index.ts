import { realSeconds, formatSeconds } from '@/sdk/time-scale'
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
import { describeDiff, MISS, REVEAL, ROUNDS, StopwatchLogic, VISIBLE } from './logic'
import { StopwatchScene3D } from './scene3d'

const PODIUM_SEC = 5.5

class Stopwatch implements MiniGame {
  private logic!: StopwatchLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: StopwatchScene3D
  private particles!: three.ParticleSystem
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private offsetMs = 0 // 伺服器時鐘 ms − 遊戲時間 ms
  private lastTickSec = -1
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()

  // 演出狀態
  private swingUntil = new Map<string, number>()
  private podiumStartAt: number | null = null
  private podiumRanks: three.RankItem[] = []
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    const raws = Array.from({ length: this.ctx.options?.rounds ?? ROUNDS }, () => this.ctx.random())
    this.logic = new StopwatchLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      raws,
    )

    // 1. 建立 Three.js Low Poly 3D 引擎（深邃綜藝時間大師攝影棚氛圍）
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x0f172a,
      skyBottom: 0x312e81,
      fogColor: 0x1e1b4b,
      fogNear: 55,
      fogFar: 170,
      fov: 45,
    })

    // 2. 建立 3D 時間大師秀攝影棚 + 16:9 巨型 LED 大螢幕 + 1～8 人動物與搶答台
    this.scene3d = new StopwatchScene3D(this.ctx.players)
    this.engine.scene.add(this.scene3d.stage.root)
    this.engine.scene.add(this.scene3d.podium.group)

    // 3. 建立 3D 粒子系統（按停星光火花 + 揭曉與頒獎台彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始鏡頭設於高空斜角（賽前預覽運鏡起點）
    const baseZ = this.baseCamZ()
    this.camPos.set(4.5, 10.2, baseZ + 5.2)
    this.camLook.set(0, 4.3, -2.6)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 先繪製初始 LED 大螢幕內容
    this.renderLedScreen()

    // 倒數階段（start 前）啟動預覽運鏡與 3D 動物呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.scene3d.updateAmbient(dt, this.preTime, 'intro', 0)
      this.updatePreviewCamera(dt)
      this.scene3d.stage.chars.forEach((ch) => ch.update(dt))
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    this.offsetMs = this.ctx.now() - this.ctx.gameTime() * 1000
    // 盲停碼錶不播放帶節拍的 BGM，避免干擾玩家心中默數，僅保留關鍵提示音效
    this.onPhase()
  }

  private baseCamZ() {
    const n = this.ctx.players.length
    if (n <= 4) return 16.0
    if (n <= 6) return 17.0
    return 17.8
  }

  private broadcast(state: ControllerState) {
    this.ctx.sendToPlayers(state)
    this.ctx.players.forEach((p) => {
      this.lastSent.set(p.id, this.now)
      this.pending.delete(p.id)
    })
  }

  /** 個人訊息節流：同一人最多每 300ms 一次 */
  private queue(id: string, state: ControllerState) {
    this.pending.set(id, { ...this.pending.get(id), ...state })
    this.flush(id)
  }

  private flush(id: string) {
    const st = this.pending.get(id)
    if (!st || this.now - (this.lastSent.get(id) ?? -1) < 0.3) return
    this.pending.delete(id)
    this.lastSent.set(id, this.now)
    this.ctx.sendToPlayers(st, [id])
  }

  private revealFor(id: string) {
    const L = this.logic
    const e = L.entries.get(id)![L.round]
    return {
      prompt: `第 ${L.round + 1} 輪：${describeDiff(e, this.ctx.timeScale)}`,
      score: `累計誤差 ${realSeconds(L.total(id), this.ctx.timeScale).toFixed(2)} 秒`,
      locked: true,
    }
  }

  private findRoundBestError(): number | null {
    const L = this.logic
    let best: number | null = null
    for (const p of this.ctx.players) {
      const e = L.entries.get(p.id)?.[L.round]
      if (e && e.diff !== null) {
        if (best === null || e.error < best) best = e.error
      }
    }
    return best
  }

  private applyRevealVisuals(spawnEffects: boolean) {
    const L = this.logic
    const bestErr = this.findRoundBestError()

    this.ctx.players.forEach((p) => {
      const ch = this.scene3d.stage.chars.get(p.id)
      const e = L.entries.get(p.id)?.[L.round]
      const isMiss = !e || e.diff === null
      const isBest = !isMiss && bestErr !== null && Math.abs(e!.error - bestErr) < 0.001

      if (isBest || (!isMiss && e!.error < 0.35)) {
        this.scene3d.setDeskState(p.id, 'best')
        ch?.setAnimation('victory', 1.15)
        if (spawnEffects && ch) {
          this.particles.spawnConfetti(ch.root.position.x, 2.3, ch.root.position.z, isBest ? 30 : 14)
        }
      } else if (!isMiss && e!.error < 1.0) {
        this.scene3d.setDeskState(p.id, 'good')
        ch?.setAnimation('idle', 1)
      } else {
        this.scene3d.setDeskState(p.id, 'miss')
        ch?.setAnimation('lose', 1)
      }
    })
  }

  private onPhase() {
    const L = this.logic
    const n = L.round + 1
    if (L.phase === 'intro') {
      this.swingUntil.clear()
      this.ctx.players.forEach((p) => {
        this.scene3d.setDeskState(p.id, 'idle')
        this.scene3d.stage.chars.get(p.id)?.setAnimation('idle', 1)
      })
      this.broadcast({ prompt: `第 ${n} 輪：目標 ${formatSeconds(realSeconds(L.target, this.ctx.timeScale))} 秒，準備…`, locked: true })
    } else if (L.phase === 'run') {
      this.lastTickSec = -1
      this.ctx.audio.beep(880, 0.12, 'square', 0.2)
      this.broadcast({ prompt: `第 ${n} 輪計時開始！心中數到 ${formatSeconds(realSeconds(L.target, this.ctx.timeScale))} 秒按下`, locked: false })
    } else if (L.phase === 'reveal') {
      this.ctx.audio.success()
      this.applyRevealVisuals(true)
      this.ctx.players.forEach((p) => this.queue(p.id, this.revealFor(p.id)))
    }
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    if (this.podiumStartAt !== null) return
    const id = input.playerId
    const pressAt = (this.ctx.inputTime(input) - this.offsetMs) / 1000
    if (this.logic.press(id, pressAt, this.now) === null) return

    this.ctx.audio.hit()

    const ch = this.scene3d.stage.chars.get(id)
    if (this.logic.phase === 'reveal') {
      // 揭曉期間收到延遲補記，即時更新該輪揭曉燈號與動畫
      this.applyRevealVisuals(false)
      this.queue(id, this.revealFor(id))
    } else {
      // 3D 動物拍按鈕 + 搶答台亮青白燈 + 星光火花
      if (ch) {
        ch.setAnimation('swing', 1.55)
        this.swingUntil.set(id, this.now + 0.65)
        this.particles.spawnSparks(ch.root.position.x, 1.35, ch.root.position.z + 0.95, 0x38bdf8, 12)
      }
      this.scene3d.setDeskState(id, 'pressed')
      this.queue(id, { prompt: '已按下！等其他人…', locked: true })
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))
    if (now > 0) this.offsetMs = this.ctx.now() - now * 1000

    // 判斷是否進入 3.0 秒 3D 頒獎台階段
    if (this.started && this.podiumStartAt === null && this.logic.isOver(now)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.updateAmbient(safeDt, now, 'done', 0)
      this.scene3d.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.scene3d.stage.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else {
      if (this.started) {
        if (this.logic.tick(now)) this.onPhase()
        const L = this.logic
        if (L.phase === 'run') {
          const el = now - L.runStart
          const sec = Math.floor(el)
          if (sec !== this.lastTickSec && el < VISIBLE) this.ctx.audio.tick()
          this.lastTickSec = sec
        }
        this.pending.forEach((_s, id) => this.flush(id))

        // 檢查 tick 後是否剛進入結束狀態
        if (L.isOver(now)) {
          this.enterPodium(now)
        }
      }

      // 拍按鈕動畫結束後自然回到 idle
      if (this.logic.phase === 'run') {
        this.swingUntil.forEach((until, id) => {
          if (now >= until) {
            this.swingUntil.delete(id)
            this.scene3d.stage.chars.get(id)?.setAnimation('idle', 1)
          }
        })
      }

      const runElapsed = this.logic.phase === 'run' ? Math.max(0, now - this.logic.runStart) : 0
      this.scene3d.updateAmbient(safeDt, now, this.logic.phase, runElapsed)
      this.updateStageCamera(safeDt)
      this.scene3d.stage.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      this.renderLedScreen()
    }

    this.engine.render()
    this.renderHud()
  }

  private enterPodium(now: number) {
    if (this.podiumStartAt !== null) return
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 時間大師頒獎典禮！', locked: true })

    this.podiumRanks = three.rankByScores(
      this.ctx.players,
      this.logic.scores(),
      this.logic.details(),
      true,
    )
    this.scene3d.podium.placeCharacters(this.podiumRanks, this.scene3d.stage.chars, this.particles)
  }

  private updatePreviewCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    const baseZ = this.baseCamZ()
    const startPos = new THREE.Vector3(4.5, 10.2, baseZ + 5.2)
    const readyPos = new THREE.Vector3(0, 5.1, baseZ)
    const startLook = new THREE.Vector3(0, 4.3, -2.6)
    const readyLook = new THREE.Vector3(0, 4.0, -2.6)

    this.camPos.lerpVectors(startPos, readyPos, ease)
    this.camLook.lerpVectors(startLook, readyLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 7 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updateStageCamera(dt: number) {
    const baseZ = this.baseCamZ()
    const isReveal = this.logic.phase === 'reveal'
    const sway = Math.sin(this.now * 0.55) * 0.55
    const desiredPos = new THREE.Vector3(sway, isReveal ? 4.85 : 5.1, isReveal ? baseZ - 0.85 : baseZ)
    const desiredLook = new THREE.Vector3(0, isReveal ? 4.15 : 4.0, -2.6)

    const k = Math.min(1, dt * 4.5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private renderLedScreen() {
    const L = this.logic
    const pressedIds = new Set<string>()
    this.ctx.players.forEach((p) => {
      if (L.pressedThisRound(p.id)) pressedIds.add(p.id)
    })

    const elapsed = L.phase === 'run' ? Math.max(0, this.now - L.runStart) : 0
    const revealProgress =
      L.phase === 'reveal'
        ? Math.max(0, Math.min(1, (this.now - L.phaseStart) / Math.max(0.2, REVEAL * 0.72)))
        : L.phase === 'done'
          ? 1
          : 0

    this.scene3d.renderScreen({
      phase: L.phase,
      round: L.round,
      target: L.targets[L.round] ?? L.target ?? 0,
      timeScale: this.ctx.timeScale,
      elapsed,
      revealProgress,
      players: this.ctx.players,
      pressedIds,
      entries: L.entries,
      bestError: L.phase === 'reveal' || L.phase === 'done' ? this.findRoundBestError() : null,
    })
  }

  /** 計算 HUD 即時累計誤差排名（只累計已揭曉的輪次，避免開局顯示 15.00s） */
  private computeLiveRanks(): three.RankItem[] {
    const L = this.logic
    const completedRounds = L.phase === 'reveal' || L.phase === 'done' ? L.round + 1 : L.round
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}

    this.ctx.players.forEach((p) => {
      if (completedRounds <= 0) {
        scores[p.id] = 0
        details[p.id] = L.pressedThisRound(p.id) ? '✅ 已按' : '0.00s'
      } else {
        const list = L.entries.get(p.id) ?? []
        let sum = 0
        for (let r = 0; r < completedRounds; r++) {
          sum += list[r]?.error ?? MISS
        }
        const rounded = Math.round(realSeconds(sum, this.ctx.timeScale) * 100) / 100
        scores[p.id] = rounded
        details[p.id] = `${rounded.toFixed(2)}s`
      }
    })

    return three.rankByScores(this.ctx.players, scores, details, true)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '時間大師頒獎典禮', this.ctx.players, this.podiumRanks, width, height)
      return
    }

    // 1. 頂部倒數條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 2. 左上補充膠囊（y = 92 >= 86，確保不與主持人工具列重疊）
    const L = this.logic
    const roundText = L.phase === 'done' ? '全部結束' : `第 ${L.round + 1}/${this.logic.rounds} 輪`
    const targetVal = realSeconds(L.targets[L.round] ?? L.target ?? 0, this.ctx.timeScale).toFixed(1)
    draw.roundRect(g, 36, 92, 410, 56, 28, 'rgba(15, 23, 42, 0.82)', '#facc15', 3.5)
    draw.text(g, `⏱️ ${roundText} ・ 目標 ${targetVal} 秒`, 241, 121, 26, '#fde047')

    // 3. 底部即時排名膠囊條（2～8 人緊湊防重疊）
    three.drawHudRankBar(g, this.ctx.players, this.computeLiveRanks(), width, height)
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    this.offsetMs = this.ctx.now() - this.ctx.gameTime() * 1000
  }

  onPlayerDisconnected() {
    // 單鍵遊戲沒有連續狀態；斷線沒按的輪次算 5 秒誤差
  }

  getResult() {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    const scores = Object.fromEntries(Object.entries(this.logic.scores()).map(([id, score]) => [id, realSeconds(score, this.ctx.timeScale)]))
    const details = Object.fromEntries(Object.entries(scores).map(([id, score]) => [id, `總誤差 ${score.toFixed(2)} 秒`]))
    return { scores, lowerIsBetter: true, details }
  }

  destroy() {
    this.destroyed = true
    this.ctx.audio.stopBgm()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '023-stopwatch',
  thumbnail: '⏱️',
  instructions: [
    `共 ${ROUNDS} 輪，每輪大螢幕會給一個目標秒數（5～10 秒）`,
    `碼錶開始跑 ${VISIBLE} 秒後就會蓋上簾幕，心中默數到目標秒數時按下手機按鈕`,
    `每輪只算第一下；沒按或太晚算 ${MISS} 秒誤差，3 輪總誤差最小的人登上頒獎台！`,
  ],
  controller: { type: 'single-button', label: '停！' },
  scoring: { lowerIsBetter: true, unit: '秒' },
  create: (ctx) => new Stopwatch(ctx),
})
