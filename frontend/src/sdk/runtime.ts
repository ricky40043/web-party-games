import { SynthAudio } from './audio'
import { serverClock } from './clock'
import { inputLatency } from './latency'
import { seededRandom } from './random'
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
  options?: Readonly<Record<string, number>>
  players: RosterPlayer[]
  stage: HTMLElement
  sendToPlayers: (state: ControllerState, targets?: string[]) => void
  onResult: (result: GameResult) => void
  onError?: (message: string) => void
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
  private audio = new SynthAudio()
  private elapsed = 0
  private lastFrame = 0
  private loopId = 0
  private started = false
  private ready = false
  private wantStart = false
  private paused = false
  private ended = false
  private resultSent = false
  private destroyed = false
  private failed = false
  private connected = new Set<string>()

  constructor(private opts: RuntimeOptions) {
    const raf = opts.raf ?? ((cb) => window.requestAnimationFrame(cb))
    const caf = opts.caf ?? ((id) => window.cancelAnimationFrame(id))
    this.raf = raf
    this.caf = caf
    const self = this
    const random = seededRandom(opts.roundId)
    const players = opts.players
    players.forEach((p) => this.connected.add(p.id))

    this.ctx = {
      gameId: opts.game.gameId,
      roundId: opts.roundId,
      practice: opts.practice,
      options: opts.options,
      players,
      stage: opts.stage,
      duration: opts.game.meta.duration,
      random,
      player: (id) => players.find((p) => p.id === id),
      inputTime: (input) => {
        // 玩家時間經過時鐘校正；偏離伺服器收到時間超過 1 秒或在未來，代表時鐘不可信
        const t = input.timestamp
        if (!Number.isFinite(t) || t > input.serverTs + 50 || input.serverTs - t > 1000) return input.serverTs
        return t
      },
      now: () => serverClock.now(),
      gameTime: () => self.elapsed,
      createCanvas: () => self.createCanvas(),
      sendToPlayers: (state, targets) => opts.sendToPlayers(state, targets),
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
          if (!self.destroyed && !self.failed) fn()
        }, ms)
        self.timeouts.add(id)
        return id
      },
      setInterval: (fn, ms) => {
        const id = window.setInterval(() => {
          if (!self.destroyed && !self.failed) fn()
        }, ms)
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
          if (!self.destroyed && !self.failed) fn(t)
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
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'
    this.opts.stage.appendChild(canvas)
    const g = canvas.getContext('2d') as CanvasRenderingContext2D
    return { canvas, g, width: STAGE_W, height: STAGE_H }
  }

  async init() {
    this.game = this.opts.game.create(this.ctx)
    await this.game.initialize()
    if (this.game.loadAssets) await this.game.loadAssets()
    if (this.destroyed) return
    // 初始化失敗或 context 遺失時明確停止，不讓玩家在空白畫面盲玩。
    if (this.opts.stage.querySelector('canvas[data-render-engine="fallback"]')) {
      this.fail('無法啟動 3D 畫面，請重新開始這款或跳過')
      return
    }
    for (const canvas of this.opts.stage.querySelectorAll('canvas[data-render-engine="webgl"]')) {
      this.ctx.addListener(canvas, 'webglcontextlost', (event) => {
        event.preventDefault()
        this.fail('3D 畫面已中斷，請重新開始這款或跳過')
      })
    }
    // 倒數期間也畫一次初始畫面
    this.game.update(0, 0)
    this.ready = true
    if (this.wantStart && !this.paused) this.start()
  }

  /** 倒數結束時呼叫；遊戲還在載入的話等載完再開始 */
  start() {
    if (this.started || this.destroyed || this.failed || this.paused) return
    if (!this.ready) {
      this.wantStart = true
      return
    }
    this.started = true
    this.game.start()
    this.lastFrame = 0
    this.loop()
  }

  private loop = () => {
    this.loopId = this.raf((t) => {
      if (this.destroyed || this.failed || this.resultSent) return
      // 遊戲時鐘使用實際經過時間；限制物理步長以避免掉幀造成不穩定。
      const elapsed = this.lastFrame ? Math.max(0, (t - this.lastFrame) / 1000) : 1 / 60
      this.lastFrame = t
      if (!this.paused) this.step(Math.min(0.1, elapsed), elapsed)
      if (!this.destroyed && !this.failed && !this.resultSent) this.loop()
    })
  }

  /** 推進一格（測試可以直接呼叫） */
  step(dt: number, elapsed = dt) {
    if (this.destroyed || this.failed || this.resultSent || this.paused || !this.started) return
    this.elapsed += elapsed
    if (this.scheduled.length) {
      const due = this.scheduled.filter((s) => s.at <= this.elapsed)
      if (due.length) {
        this.scheduled = this.scheduled.filter((s) => s.at > this.elapsed)
        due.sort((a, b) => a.at - b.at).forEach((s) => s.fn())
      }
    }
    try {
      this.game.update(dt, this.elapsed)
      this.checkResult()
    } catch (err) {
      this.fail('遊戲執行失敗，請重新開始這款或跳過', err)
    }
  }

  private fail(message: string, error?: unknown) {
    if (this.destroyed || this.failed || this.resultSent) return
    this.failed = true
    this.wantStart = false
    this.caf(this.loopId)
    this.audio.stopBgm()
    if (error) console.error(message, error)
    this.opts.onError?.(message)
  }

  private checkResult() {
    if (this.resultSent) return
    const result = this.game.getResult()
    if (!result && !this.ended) return
    if (!result) return
    this.resultSent = true
    this.opts.onResult(result)
  }

  input(input: PlayerInput) {
    if (this.destroyed || this.failed || this.resultSent || !this.started || this.paused) return
    if (input.roundId !== this.opts.roundId) return
    inputLatency.add(serverClock.now() - input.timestamp)
    try { this.game.onPlayerInput(input) } catch (err) { this.fail('遊戲操作失敗，請重新開始這款或跳過', err) }
  }

  playerConnection(playerId: string, connected: boolean) {
    if (this.destroyed || !this.game) return
    if (!connected && this.connected.has(playerId)) {
      this.connected.delete(playerId)
      this.game.onPlayerDisconnected(playerId)
    } else if (connected && !this.connected.has(playerId) && this.opts.players.some((p) => p.id === playerId)) {
      this.connected.add(playerId)
      this.game.onPlayerReconnected?.(playerId)
    }
  }

  pause() {
    if (this.paused || this.destroyed || this.failed) return
    this.paused = true
    this.wantStart = false
    if (this.started) this.game.pause()
  }

  resume() {
    if (!this.paused || this.destroyed || this.failed) return
    this.paused = false
    this.lastFrame = 0
    if (this.started) this.game.resume()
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
    this.audio.close()
    this.opts.stage.replaceChildren()
  }
}
