import { activeMotionGame, setActiveMotionGame } from '@/animations/actions'
import { RhythmMusic } from './rhythm-music'
import { isRhythmGame } from './rhythm-clock'
import { gameRoster } from './character-usage'
import { SynthAudio } from './audio'
import { serverClock } from './clock'
import { inputLatency } from './latency'
import { seededRandom } from './random'
import { logicalSeconds, normalizeTimeScale, scaleTimestamp } from './time-scale'
import type {
  Canvas2D,
  ControllerState,
  GameContext,
  GameResult,
  MiniGame,
  PlayerInput,
  ResolvedGame,
  RosterPlayer,
} from './types'

export const STAGE_W = 1920
export const STAGE_H = 1080

export interface RuntimeOptions {
  game: ResolvedGame
  roundId: string
  practice: boolean
  timeScale?: number
  options?: Readonly<Record<string, number>>
  players: RosterPlayer[]
  stage: HTMLElement
  sendToPlayers: (state: ControllerState, targets?: string[]) => void
  onResult: (result: GameResult) => void
  /** 測試用：換掉 requestAnimationFrame */
  raf?: (cb: FrameRequestCallback) => number
  caf?: (id: number) => void
}

/**
 * 一個回合的遊戲執行器。負責：
 * - 依序呼叫 MiniGame 生命週期
 * - 維護「遊戲時間」（暫停不前進）與 ctx.after 排程
 * - 追蹤所有 timer / listener / animation frame / audio / canvas，destroy 時全部回收
 * - 遊戲回報結果（getResult 非 null）時只送一次 onResult
 */
export class GameRuntime {
  readonly ctx: GameContext
  private game!: MiniGame
  private timeouts = new Set<number>()
  private intervals = new Set<number>()
  private frames = new Set<number>()
  private listeners: { target: EventTarget; type: string; fn: EventListener }[] = []
  private scheduled: { at: number; fn: () => void; id: number }[] = []
  private schedSeq = 0
  private audio: SynthAudio
  private readonly timeScale: number
  private musicEpoch = 0
  private musicStarting = false
  private get chartMusic() { return this.ctx.music }
  private readonly rhythm: boolean
  private rhythmStartedAt = 0
  private rhythmOffset = 0
  private lastRhythmSync = -Infinity
  private earlyRhythmSynced = false
  private rhythmPlayerState = new Map<string, ControllerState>()
  private musicGuideAdded = false
  private elapsed = 0
  private lastFrame: number | null = null
  private loopId = 0
  private started = false
  private ready = false
  private wantStart = false
  private gate: 'none' | 'waiting' | 'done' = 'none'
  private musicUnlocked = false
  private paused = false
  private ended = false
  private resultSent = false
  private destroyed = false
  private connected = new Set<string>()

  constructor(private opts: RuntimeOptions) {
    this.timeScale = normalizeTimeScale(opts.timeScale)
    this.rhythm = isRhythmGame(opts.game.gameId)
    this.audio = new SynthAudio(this.timeScale)
    const origin = serverClock.now()
    const logicalTimestamp = (ms: number) => this.timeScale === 1 ? ms : scaleTimestamp(ms, origin, this.timeScale)
    const raf = opts.raf ?? ((cb) => window.requestAnimationFrame(cb))
    const caf = opts.caf ?? ((id) => window.cancelAnimationFrame(id))
    this.raf = raf
    this.caf = caf
    const self = this
    const random = seededRandom(opts.roundId)
    const players = gameRoster(opts.players,opts.game.gameId)
    players.forEach((p) => this.connected.add(p.id))
    opts.stage.dataset.gameId = opts.game.gameId
    setActiveMotionGame(opts.game.gameId)

    this.ctx = {
      gameId: opts.game.gameId,
      roundId: opts.roundId,
      practice: opts.practice,
      timeScale: this.timeScale,
      options: opts.options,
      players,
      stage: opts.stage,
      duration: opts.game.meta.duration,
      random,
      player: (id) => players.find((p) => p.id === id),
      inputTime: (input) => {
        // 玩家時間經過時鐘校正；偏離伺服器收到時間超過 1 秒或在未來，代表時鐘不可信
        const t = input.timestamp
        const trusted = !Number.isFinite(t) || t > input.serverTs + 50 || input.serverTs - t > 1000 ? input.serverTs : t
        if (self.rhythm && self.started) {
          return self.musicEpoch + self.rhythmSeconds() * 1000 - (serverClock.now() - trusted) / self.timeScale
        }
        return logicalTimestamp(trusted)
      },
      now: () => self.rhythm && self.started ? self.musicEpoch + self.rhythmSeconds() * 1000 : logicalTimestamp(serverClock.now()),
      gameTime: () => self.rhythm && self.started ? self.rhythmSeconds() : self.elapsed,
      createCanvas: () => self.createCanvas(),
      sendToPlayers: (state, targets) => {
        if (self.rhythm) {
          if (state.phoneVisual?.kind === 'rhythm' && self.chartMusic && !self.musicGuideAdded && !/^0(?:20|34)-/.test(self.ctx.gameId)) {
            self.chartMusic.addGuide(state.phoneVisual.notes)
            self.musicGuideAdded = true
          }
          // Keep round UI state for a reconnect, but never replay a player's old hit effect.
          const { feedback: _feedback, ...snapshot } = state
          for (const id of targets ?? players.map(p => p.id)) {
            self.rhythmPlayerState.set(id, { ...self.rhythmPlayerState.get(id), ...snapshot })
          }
        }
        opts.sendToPlayers(state, targets)
      },
      after: (sec, fn) => {
        const id = ++self.schedSeq
        self.scheduled.push({ at: self.elapsed + sec, fn, id })
        return () => {
          self.scheduled = self.scheduled.filter((s) => s.id !== id)
        }
      },
      setTimeout: (fn, ms) => {
        const id = window.setTimeout(() => {
          self.timeouts.delete(id)
          if (!self.destroyed) fn()
        }, ms * self.timeScale)
        self.timeouts.add(id)
        return id
      },
      setInterval: (fn, ms) => {
        const id = window.setInterval(() => {
          if (!self.destroyed) fn()
        }, ms * self.timeScale)
        self.intervals.add(id)
        return id
      },
      addListener: (target, type, fn) => {
        target.addEventListener(type as string, fn as EventListener)
        self.listeners.push({ target, type: type as string, fn: fn as EventListener })
      },
      requestFrame: (fn) => {
        const id = raf((t) => {
          self.frames.delete(id)
          if (!self.destroyed) fn(t)
        })
        self.frames.add(id)
        return id
      },
      audio: this.audio,
      end: () => {
        self.ended = true
      },
    }
  }

  private raf: (cb: FrameRequestCallback) => number
  private caf: (id: number) => void

  private createCanvas(): Canvas2D {
    const canvas = document.createElement('canvas')
    canvas.width = STAGE_W
    canvas.height = STAGE_H
    canvas.dataset.gameTimeScale = String(this.timeScale)
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'
    this.opts.stage.appendChild(canvas)
    const g = canvas.getContext('2d') as CanvasRenderingContext2D
    return { canvas, g, width: STAGE_W, height: STAGE_H }
  }

  async init() {
    const music = await RhythmMusic.load(this.ctx.gameId, this.ctx.roundId, this.ctx.duration, this.timeScale, this.ctx.options?.musicTrack)
    if(this.destroyed){music?.close();return}
    this.ctx.music=music
    this.game = this.opts.game.create(this.ctx)
    await this.game.initialize()
    if (this.game.loadAssets) await this.game.loadAssets()
    if (this.destroyed) return
    // 倒數期間也畫一次初始畫面
    this.game.update(0, 0)
    this.ready = true
    if (this.wantStart) this.start()
  }

  /** 倒數結束時呼叫；遊戲還在載入的話等載完再開始 */
  start() {
    if (this.started || this.destroyed) return
    if (this.paused) { this.wantStart = true; return }
    if (!this.ready) {
      this.wantStart = true
      return
    }
    // Unlock audio first, so a game's beforeStart can already play sound (e.g. a metronome).
    if(this.ctx.music&&!this.musicUnlocked){
      if(this.musicStarting)return
      this.musicStarting=true
      void this.ctx.music.unlock(this.opts.stage,true).then(ok=>{
        this.musicStarting=false
        if(this.destroyed||this.started)return
        if(!ok)this.ctx.music?.useSilentClock()
        this.musicUnlocked=true
        if(!this.paused)this.start()
        else this.wantStart=true
      })
      return
    }
    if (this.game.beforeStart && this.gate !== 'done') {
      if (this.gate === 'waiting') return
      this.gate = 'waiting'
      void this.game.beforeStart().catch(() => {}).then(() => {
        this.gate = 'done'
        if (this.destroyed || this.started) return
        if (!this.paused) this.start()
        else this.wantStart = true
      })
      return
    }
    this.startReady()
  }

  private startReady(){
    this.musicEpoch=this.ctx.now()
    this.rhythmStartedAt = performance.now()
    this.earlyRhythmSynced = false
    this.started = true
    this.game.start()
    this.ctx.music?.start()
    this.syncRhythmClock()
    this.lastFrame = null
    this.loop()
  }

  private rhythmTransportSeconds() {
    if (this.chartMusic) return this.chartMusic.transportSeconds?.() ?? this.chartMusic.position()
    return this.rhythmOffset + (this.paused ? 0 : Math.max(0, performance.now() - this.rhythmStartedAt) / (1000 * this.timeScale))
  }

  private rhythmSeconds() {
    if (this.chartMusic) return this.chartMusic.position()
    return this.rhythmOffset + (this.paused ? 0 : Math.max(0, performance.now() - this.rhythmStartedAt) / (1000 * this.timeScale))
  }

  private syncRhythmClock(targets?: string[]) {
    if (!this.rhythm || !this.started) return
    const serverMs = serverClock.now()
    if (!targets) this.lastRhythmSync = serverMs
    this.opts.sendToPlayers({ rhythmClock: {
      serverMs, songMs: this.rhythmTransportSeconds() * 1000, timeScale: this.timeScale, paused: this.paused || this.resultSent,
    } }, targets)
  }

  private loop = () => {
    this.loopId = this.raf((t) => {
      if (this.destroyed) return
      const elapsed = this.lastFrame === null ? 0 : Math.max(0, (t - this.lastFrame) / 1000)
      this.lastFrame = t
      if (!this.paused) this.advanceFrame(elapsed)
      this.loop()
    })
  }

  /** 推進一格（測試可以直接呼叫） */
  step(dt: number) {
    if (this.destroyed || this.paused || !this.started) return
    this.advanceFrame(dt, dt)
  }

  // Elapsed time follows the clock even at low FPS; cap only the visual integration step.
  private advanceFrame(realElapsed: number, visualDt = Math.min(0.1, realElapsed)) {
    if (this.destroyed || this.paused || !this.started || this.resultSent) return
    const dt = logicalSeconds(visualDt, this.timeScale)
    this.elapsed = this.rhythm ? this.rhythmSeconds() : this.elapsed + logicalSeconds(realElapsed, this.timeScale)
    if (this.rhythm && !this.earlyRhythmSynced && this.elapsed >= 0.25) {
      this.earlyRhythmSynced = true
      this.syncRhythmClock()
    }
    if (this.rhythm && serverClock.now() >= this.lastRhythmSync + 1500) this.syncRhythmClock()
    if (this.scheduled.length) {
      const due = this.scheduled.filter((s) => s.at <= this.elapsed)
      if (due.length) {
        this.scheduled = this.scheduled.filter((s) => s.at > this.elapsed)
        due.sort((a, b) => a.at - b.at).forEach((s) => s.fn())
      }
    }
    if (this.rhythm) this.audio.updateRhythmTrack(this.elapsed * 1000)
    this.game.update(dt, this.elapsed)
    this.checkResult()
  }

  private checkResult() {
    if (this.resultSent) return
    const result = this.game.getResult()
    if (!result && !this.ended) return
    if (!result) return
    this.resultSent = true
    this.audio.setRhythmTrack([])
    this.syncRhythmClock()
    this.ctx.music?.stop()
    this.opts.onResult(result)
  }

  input(input: PlayerInput) {
    if (this.destroyed || this.paused) return
    if (input.roundId !== this.opts.roundId) return
    if (!this.started) {
      // Only a game waiting in beforeStart hears inputs before the music starts.
      if (this.gate === 'waiting') this.game.onPlayerInput(input)
      return
    }
    const firstBeat=this.chartMusic?.firstPlayableBeat
    // Use validated input time, not arrival time: a queued tap from the silent
    // intro must not turn into a hit or a stray penalty after the intro ends.
    if(firstBeat!=null&&Math.round(this.ctx.inputTime(input)-this.musicEpoch)<Math.round(firstBeat*1000))return
    inputLatency.add(serverClock.now() - input.timestamp)
    this.game.onPlayerInput(input)
  }

  playerConnection(playerId: string, connected: boolean) {
    if (this.destroyed || !this.game) return
    if (!connected && this.connected.has(playerId)) {
      this.connected.delete(playerId)
      this.game.onPlayerDisconnected(playerId)
    } else if (connected && !this.connected.has(playerId) && this.opts.players.some((p) => p.id === playerId)) {
      this.connected.add(playerId)
      this.game.onPlayerReconnected?.(playerId)
      const state = this.rhythmPlayerState.get(playerId)
      if (state) this.opts.sendToPlayers(state, [playerId])
      this.syncRhythmClock([playerId])
    }
  }

  pause() {
    if (this.paused || this.destroyed) return
    if (this.rhythm && this.started) this.rhythmOffset = this.rhythmSeconds()
    this.paused = true
    if (this.rhythm) this.audio.pauseRhythmTrack(this.rhythmOffset * 1000)
    this.ctx.music?.pause()
    this.game?.pause()
    this.syncRhythmClock()
  }

  resume() {
    if (!this.paused || this.destroyed) return
    this.rhythmStartedAt = performance.now()
    this.paused = false
    this.lastFrame = null
    this.game?.resume()
    if(this.started&&!this.resultSent){
      this.ctx.music?.resume()
      this.syncRhythmClock()
    }
    else if(this.wantStart&&!this.resultSent)this.start()
  }

  get isStarted() {
    return this.started
  }

  get roundId() {
    return this.opts.roundId
  }

  /** 目前還掛著的資源數（測試用來檢查有沒有漏收） */
  resourceCount() {
    return this.timeouts.size + this.intervals.size + this.frames.size + this.listeners.length
  }

  destroy() {
    if (activeMotionGame() === this.ctx.gameId) setActiveMotionGame(null)
    if (this.destroyed) return
    this.destroyed = true
    try {
      this.game?.destroy()
    } catch (err) {
      console.error('遊戲 destroy 失敗', err)
    }
    this.caf(this.loopId)
    this.frames.forEach((id) => this.caf(id))
    this.timeouts.forEach((id) => window.clearTimeout(id))
    this.intervals.forEach((id) => window.clearInterval(id))
    this.listeners.forEach(({ target, type, fn }) => target.removeEventListener(type, fn))
    this.frames.clear()
    this.timeouts.clear()
    this.intervals.clear()
    this.listeners = []
    this.scheduled = []
    this.ctx.music?.close()
    this.audio.close()
    this.opts.stage.replaceChildren()
  }
}
