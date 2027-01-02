import { cueFrame, liveFrame } from './gpu-pacer'
import { hasPrewarm, prewarmTick } from './three/prewarm'
import { activeMotionGame, setActiveMotionGame } from '@/animations/actions'
import { RhythmMusic } from './rhythm-music'
import { isRhythmGame } from './rhythm-clock'
import {
  RHYTHM_CALIBRATION_TAPS,
  RHYTHM_CALIBRATION_MS,
  clampRhythmOffset,
  fitCalibrationCardName,
  resolveCalibrationMode,
  type RhythmCalibrationState,
} from './rhythm-calibration'
import * as draw from './draw'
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
  practiceCalibrated?: Set<string>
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
  /** 每支手機目前應有的完整狀態；手機或主畫面重連後照這份補送 */
  private playerState = new Map<string, ControllerState>()
  private playerOffsets = new Map<string, number>()
  private calActive = false
  private calEndsPerf = 0
  private calState?: RhythmCalibrationState
  private calibrationScheduled = false
  private calReady = new Set<string>()
  private calProgress = new Map<string, { taps: number; offsetMs: number | null }>()
  private calCanvas: HTMLCanvasElement | null = null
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
      practiceCalibrated: opts.practiceCalibrated,
      timeScale: this.timeScale,
      options: opts.options,
      players,
      stage: opts.stage,
      duration: opts.game.meta.timeLimit ?? opts.game.meta.duration,
      random,
      player: (id) => players.find((p) => p.id === id),
      inputTime: (input) => {
        // 玩家時間經過時鐘校正；偏離伺服器收到時間超過 1 秒或在未來，代表時鐘不可信
        const t = input.timestamp
        const trusted = !Number.isFinite(t) || t > input.serverTs + 50 || input.serverTs - t > 1000 ? input.serverTs : t
        if (self.rhythm && self.started) {
          const offsetMs = self.playerOffsets.get(input.playerId) ?? 0
          return self.musicEpoch + self.rhythmSeconds() * 1000 - (serverClock.now() - trusted) / self.timeScale - offsetMs / self.timeScale
        }
        return logicalTimestamp(trusted)
      },
      now: () => self.rhythm && self.started ? self.musicEpoch + self.rhythmSeconds() * 1000 : logicalTimestamp(serverClock.now()),
      gameTime: () => self.rhythm && self.started ? self.rhythmSeconds() : self.elapsed,
      createCanvas: () => self.createCanvas(),
      sendToPlayers: (state, targets) => {
        if (self.rhythm && state.phoneVisual?.kind === 'rhythm' && self.chartMusic && !self.musicGuideAdded && !/^0(?:20|34)-/.test(self.ctx.gameId)) {
          self.chartMusic.addGuide(state.phoneVisual.notes)
          self.musicGuideAdded = true
        }
        // Keep round UI state for a reconnect, but never replay a player's old hit effect.
        const { feedback: _feedback, ...snapshot } = state
        for (const id of targets?.length ? targets : players.map(p => p.id)) {
          if (state.prompt && state.prompt !== self.playerState.get(id)?.prompt) cueFrame()
          self.playerState.set(id, { ...self.playerState.get(id), ...snapshot })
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
          // 倒數時的畫面也走這裡，同樣不能累積，否則開打後要先等舊畫面畫完
          if (!self.destroyed) liveFrame(() => fn(t))
        })
        self.frames.add(id)
        return id
      },
      audio: this.audio,
      end: () => {
        self.ended = true
        if (self.started && !self.destroyed && !self.resultSent && self.game) {
          queueMicrotask(() => {
            // 暫停中不搶送，恢復後由下一格結算
            if (!self.destroyed && !self.paused && !self.resultSent && self.started) self.checkResult()
          })
        }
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
    else if (hasPrewarm()) this.prewarm()
  }

  private prewarmFrame?: number

  /** 倒數期間先把整個場景（含還沒出現的頒獎台與特效）的著色器和貼圖備好；倒數一結束就停，不佔用跟拍校準或遊戲的操作時間 */
  private prewarm() {
    this.prewarmFrame = this.ctx.requestFrame(() => {
      prewarmTick()
      this.prewarm()
    })
  }

  private stopPrewarm() {
    if (this.prewarmFrame === undefined) return
    this.caf(this.prewarmFrame)
    this.frames.delete(this.prewarmFrame)
    this.prewarmFrame = undefined
  }

  /** 倒數結束時呼叫；遊戲還在載入的話等載完再開始 */
  start() {
    if (this.started || this.destroyed) return
    this.stopPrewarm()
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
    if (this.rhythm && this.gate !== 'done') {
      if (this.gate === 'waiting') return
      this.gate = 'waiting'
      void this.runRhythmCalibration().catch(() => {}).then(() => {
        this.gate = 'done'
        if (this.destroyed || this.started) return
        if (!this.paused) this.start()
        else this.wantStart = true
      })
      return
    }
    this.startReady()
  }

  private scheduleCalibrationClicks() {
    if (!this.calState || !this.ctx.music?.metronome) return
    // Use the same audio clock and output-latency compensation as the song.
    // The original wall-clock deadline and beat grid also survive a pause.
    const { beatMs } = this.calState
    const start = this.calEndsPerf - RHYTHM_CALIBRATION_MS
    const times: number[] = []
    for (let beat = 1; beat * beatMs < RHYTHM_CALIBRATION_MS; beat++) times.push(start + beat * beatMs)
    this.calibrationScheduled = this.ctx.music.metronome(times)
  }

  private runRhythmCalibration(): Promise<void> {
    if (typeof document !== 'undefined' && document.documentElement.dataset.mediaCapture !== undefined) {
      return Promise.resolve()
    }
    this.calReady.clear()
    this.calProgress.clear()
    const players = this.ctx.players
    for (const p of players) {
      if (/^local-(?!1$)/.test(p.id)) {
        this.calReady.add(p.id)
        this.calProgress.set(p.id, { taps: RHYTHM_CALIBRATION_TAPS, offsetMs: 0 })
      } else {
        this.calProgress.set(p.id, { taps: 0, offsetMs: null })
      }
    }

    const beatMs = Math.min(1000, Math.max(350, (60000 / (this.ctx.music?.bpm || 120)) * this.timeScale))
    const bpm = Math.round(60000 / beatMs)
    const originServerMs = serverClock.now()
    const nowPerf = performance.now()
    this.calActive = true
    this.calEndsPerf = nowPerf + RHYTHM_CALIBRATION_MS

    const { mode, actionLabel } = resolveCalibrationMode(this.opts.game.controller)
    this.calState = {
      gameId: this.ctx.gameId,
      round: this.ctx.roundId,
      originServerMs,
      beatMs,
      bpm,
      endsServerMs: originServerMs + RHYTHM_CALIBRATION_MS,
      mode,
      actionLabel,
    }
    this.opts.sendToPlayers({
      rhythmCalibrate: this.calState,
      locked: false,
      prompt: '',
    })

    const canvas = document.createElement('canvas')
    canvas.width = STAGE_W
    canvas.height = STAGE_H
    canvas.dataset.testid = 'rhythm-calibration-overlay'
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;z-index:50;pointer-events:none'
    this.opts.stage.appendChild(canvas)
    this.calCanvas = canvas
    const g = canvas.getContext('2d')

    this.scheduleCalibrationClicks()
    let lastBeat = 0
    let allReadySince = 0

    return new Promise<void>((resolve) => {
      const finish = () => {
        if (!this.calActive) return
        window.clearTimeout(deadline)
        this.timeouts.delete(deadline)
        this.ctx.music?.stopMetronome?.()
        this.calState = undefined
        this.calActive = false
        this.calCanvas?.remove()
        this.calCanvas = null
        if (!this.destroyed) {
          this.opts.sendToPlayers({ rhythmCalibrate: null, locked: false })
        }
        resolve()
      }

      // Wall-clock deadline, independent of game speed, animation throttling and late inputs.
      const deadline = window.setTimeout(finish, RHYTHM_CALIBRATION_MS)
      this.timeouts.add(deadline)
      const tick = (perf: number) => {
        if (this.destroyed || !this.calActive || perf >= this.calEndsPerf) {
          finish()
          return
        }
        const elapsedMs = serverClock.now() - originServerMs
        const currentBeat = Math.floor(elapsedMs / beatMs)
        if (!this.calibrationScheduled && !this.paused && currentBeat >= 1 && currentBeat > lastBeat) {
          lastBeat = currentBeat
          const downbeat = currentBeat % 4 === 1
          this.audio.beep(downbeat ? 987.77 : 659.25, 0.075, 'triangle', downbeat ? 0.17 : 0.13)
          this.audio.beep(downbeat ? 196 : 146.83, 0.085, 'sine', downbeat ? 0.12 : 0.08)
        }

        const allReady = players.every((p) => this.calReady.has(p.id))
        if (allReady) {
          if (!allReadySince) allReadySince = perf
          if (perf - allReadySince >= 550) {
            finish()
            return
          }
        }

        if (g) {
          this.drawCalibrationOverlay(g, elapsedMs, beatMs, Math.max(0, (this.calEndsPerf - perf) / 1000))
        }
        this.ctx.requestFrame(tick)
      }
      this.ctx.requestFrame(tick)
    })
  }

  private handleCalibrationInput(input: PlayerInput) {
    const data = (input.inputData ?? {}) as Record<string, unknown>
    if (input.inputType === 'rhythm-cal-progress') {
      const taps = Math.max(0, Math.min(RHYTHM_CALIBRATION_TAPS, Number(data.taps) || 0))
      const rawOffset = typeof data.offsetMs === 'number' && Number.isFinite(data.offsetMs)
        ? clampRhythmOffset(data.offsetMs)
        : null
      if (rawOffset !== null) this.playerOffsets.set(input.playerId, rawOffset)
      this.calProgress.set(input.playerId, { taps, offsetMs: rawOffset })
      return
    }
    if (input.inputType === 'rhythm-cal-done') {
      const offsetMs = clampRhythmOffset(Number(data.offsetMs) || 0)
      this.playerOffsets.set(input.playerId, offsetMs)
      this.calReady.add(input.playerId)
      const prev = this.calProgress.get(input.playerId)
      this.calProgress.set(input.playerId, { taps: prev?.taps || RHYTHM_CALIBRATION_TAPS, offsetMs })
    }
  }

  private drawCalibrationOverlay(g: CanvasRenderingContext2D, elapsedMs: number, beatMs: number, leftSec: number) {
    const w = STAGE_W
    const h = STAGE_H
    const phase = (((elapsedMs % beatMs) + beatMs) % beatMs) / beatMs
    const pulse = elapsedMs >= beatMs ? Math.max(0, 1 - phase / 0.35) : 0

    g.clearRect(0, 0, w, h)
    g.fillStyle = 'rgba(6, 16, 30, 0.72)'
    g.fillRect(0, 0, w, h)

    const { actionLabel } = resolveCalibrationMode(this.opts.game.controller)
    draw.roundRect(g, w / 2 - 440, 56, 880, 132, 24, '#071c2cee', '#67e8f9', 2.5)
    draw.text(g, '🎯 開局拍點自動校正', w / 2, 100, 42, '#f0fdff')
    draw.text(
      g,
      `跟著節拍「${actionLabel}」${RHYTHM_CALIBRATION_TAPS} 下，自動補償延遲（剩餘 ${Math.ceil(leftSec)} 秒）`,
      w / 2,
      152,
      23,
      '#a5f3fc',
    )

    const cx = w / 2
    const cy = h * 0.49
    const targetR = 136
    const spawnR = 32
    const approachR = spawnR + (targetR - spawnR) * phase

    g.save()
    g.beginPath()
    g.arc(cx, cy, targetR + 24, 0, Math.PI * 2)
    g.fillStyle = 'rgba(8, 28, 44, 0.88)'
    g.fill()
    g.lineWidth = 3
    g.strokeStyle = 'rgba(103, 232, 249, 0.45)'
    g.stroke()

    g.beginPath()
    g.arc(cx, cy, targetR, 0, Math.PI * 2)
    g.lineWidth = 6 + pulse * 6
    g.strokeStyle = pulse > 0.35 ? '#fde047' : '#67e8f9'
    g.stroke()

    g.beginPath()
    g.arc(cx, cy, approachR, 0, Math.PI * 2)
    g.lineWidth = 5
    g.strokeStyle = 'rgba(255, 255, 255, 0.92)'
    g.stroke()
    g.restore()

    draw.text(g, pulse > 0.4 ? '現在！' : '跟拍', cx, cy + 12, pulse > 0.4 ? 44 : 30, pulse > 0.4 ? '#fde047' : '#e0faff')

    const players = this.ctx.players
    const cardW = Math.min(340, Math.floor((w - 160) / Math.max(1, players.length)) - 14)
    const totalW = players.length * cardW + Math.max(0, players.length - 1) * 14
    const startX = (w - totalW) / 2
    const cardY = h - 220

    players.forEach((p, idx) => {
      const x = startX + idx * (cardW + 14)
      const ready = this.calReady.has(p.id)
      const prog = this.calProgress.get(p.id) ?? { taps: 0, offsetMs: null }
      draw.roundRect(g, x, cardY, cardW, 138, 18, ready ? '#063d2eee' : '#0b2236ee', ready ? '#34d399' : p.hex, 3)
      const label = fitCalibrationCardName(`${p.emoji} ${p.name}`, cardW - 28, (s, size) => {
        g.save()
        g.font = `800 ${size}px system-ui, "Noto Sans TC", "PingFang TC", sans-serif`
        const width = g.measureText(s).width
        g.restore()
        return width
      })
      draw.text(g, label.text, x + cardW / 2, cardY + 34, label.size, '#f8fafc')
      const dots = Array.from({ length: RHYTHM_CALIBRATION_TAPS }, (_, k) => (k < prog.taps ? '●' : '○')).join(' ')
      draw.text(g, dots, x + cardW / 2, cardY + 74, 24, ready ? '#6ee7b7' : '#7dd3fc')
      const offsetStr = prog.offsetMs === null ? '' : `${prog.offsetMs >= 0 ? '+' : ''}${prog.offsetMs}ms`
      const status = ready
        ? `✅ 已就緒${offsetStr ? ` (${offsetStr})` : ''}`
        : prog.taps >= RHYTHM_CALIBRATION_TAPS && prog.offsetMs !== null
          ? `已測量 (${offsetStr})`
          : `還有 ${RHYTHM_CALIBRATION_TAPS - prog.taps} 拍`
      draw.text(g, status, x + cardW / 2, cardY + 112, 20, ready ? '#a7f3d0' : '#bae6fd')
    })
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
    const songMs = this.rhythmTransportSeconds() * 1000
    const paused = this.paused || this.resultSent
    const hasCustomOffset = this.playerOffsets.size > 0
    if (!hasCustomOffset) {
      this.opts.sendToPlayers({ rhythmClock: { serverMs, songMs, timeScale: this.timeScale, paused, offsetMs: 0 } }, targets)
      return
    }
    const list = targets ?? this.ctx.players.map((p) => p.id)
    for (const id of list) {
      const offsetMs = this.playerOffsets.get(id) ?? 0
      this.opts.sendToPlayers({ rhythmClock: { serverMs, songMs, timeScale: this.timeScale, paused, offsetMs } }, [id])
    }
  }

  private loop = () => {
    this.loopId = this.raf((t) => {
      if (this.destroyed) return
      const elapsed = this.lastFrame === null ? 0 : Math.max(0, (t - this.lastFrame) / 1000)
      this.lastFrame = t
      if (!this.paused) liveFrame(() => this.advanceFrame(elapsed))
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
      // Only a game waiting in beforeStart or built-in calibration hears inputs before the music starts.
      if (this.calActive) {
        this.handleCalibrationInput(input)
        return
      }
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
    } else if (connected && this.opts.players.some((p) => p.id === playerId)) {
      if (!this.connected.has(playerId)) {
        this.connected.add(playerId)
        this.game.onPlayerReconnected?.(playerId)
      }
      // 換新連線時舊連線可能還沒斷，伺服器只會通知接回；中間送到舊連線的狀態一樣要補
      this.resyncPhones([playerId])
    }
  }

  /** 補送手機目前的完整狀態；不帶名單 = 全部（主畫面斷線期間送出的更新都沒到） */
  resyncPhones(targets = this.ctx.players.map((p) => p.id)) {
    if (this.destroyed) return
    if (this.calState) {
      this.opts.sendToPlayers({ rhythmCalibrate: this.calState, locked: false, prompt: '' }, targets)
      return
    }
    for (const id of targets) {
      const state = this.playerState.get(id)
      if (state) this.opts.sendToPlayers(state, [id])
    }
    this.syncRhythmClock(targets)
  }

  pause() {
    if (this.paused || this.destroyed) return
    if (this.rhythm && this.started) this.rhythmOffset = this.rhythmSeconds()
    this.paused = true
    if (this.rhythm) this.audio.pauseRhythmTrack(this.rhythmOffset * 1000)
    if (this.calActive) this.ctx.music?.stopMetronome?.()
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
    if (this.calActive) this.scheduleCalibrationClicks()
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
    this.calActive = false
    this.calCanvas?.remove()
    this.calCanvas = null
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
