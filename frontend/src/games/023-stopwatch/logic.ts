import { realSeconds } from '@/sdk/time-scale'
/**
 * 023 盲停碼錶：純規則，不碰畫面。所有時間都是遊戲秒。
 * 每輪流程：intro（顯示目標秒數）→ run（碼錶開始跑，VISIBLE 秒後隱藏）→ reveal（公布每人誤差）
 * - 目標秒數 MIN_T～MAX_T 隨機；為了保證 3 輪一定在場地時間內跑完，必要時會把目標往下夾
 * - 玩家按下的時間（ctx.inputTime 換算）− 該輪開始時間 = 玩家的秒數；誤差 = |秒數 − 目標|
 * - 每輪每人只算第一下；超過目標 LATE 秒還沒按、或整輪沒按，誤差 = MISS 秒
 * - 全員都按了就提早公布；3 輪結束或時間到結束
 * - 原始分數：3 輪總誤差（秒，越低越好）
 */
export const ROUNDS = 3
export const MIN_T = 5
export const MAX_T = 10
export const INTRO = 0.8
export const VISIBLE = 2.5
export const LATE = 1.5
export const REVEAL = 1.4
export const MISS = 5
export const ALL_PRESSED_DELAY = 0.4
export const END_MARGIN = 0.3
const MIN_ROUND = INTRO + MIN_T + LATE + REVEAL

export type Phase = 'intro' | 'run' | 'reveal' | 'done'

export interface RoundEntry {
  diff: number | null // 按下秒數 − 目標（負 = 太早），null = 沒按
  error: number // 該輪誤差（秒）
}

const r2 = (v: number) => Math.round(v * 100) / 100

export class StopwatchLogic {
  phase: Phase = 'intro'
  round = 0 // 0-based
  targets: number[] = []
  phaseStart = 0
  runStart = 0
  lastPressSeen = 0
  entries = new Map<string, RoundEntry[]>()

  get rounds() {
    return this.raws.length
  }

  constructor(
    readonly ids: string[],
    readonly duration: number,
    readonly raws: number[], // ROUNDS 個 0～1 的亂數
  ) {
    ids.forEach((id) => this.entries.set(id, []))
    this.beginRound(0)
  }

  /** 依目前時間算出這一輪可用的最大目標，保證剩下的輪次（最壞情況）也跑得完 */
  maxTargetAt(now: number, roundIdx: number) {
    const after = this.rounds - roundIdx - 1
    return this.duration - END_MARGIN - now - INTRO - LATE - REVEAL - after * MIN_ROUND
  }

  private beginRound(now: number) {
    const raw = this.raws[this.round] ?? 0.5
    const want = MIN_T + raw * (MAX_T - MIN_T)
    const t = Math.max(MIN_T, Math.min(want, this.maxTargetAt(now, this.round)))
    this.targets[this.round] = Math.round(t * 10) / 10
    this.phase = 'intro'
    this.phaseStart = now
  }

  get target() {
    return this.targets[this.round]
  }

  get deadline() {
    return this.runStart + this.target + LATE
  }

  pressedThisRound(id: string) {
    const e = this.entries.get(id)
    return !!e && e[this.round] !== undefined && e[this.round].diff !== null
  }

  allPressed() {
    return this.ids.every((id) => this.pressedThisRound(id))
  }

  /** 推進流程，回傳 phase 有沒有改變 */
  tick(now: number): boolean {
    const before = `${this.phase}:${this.round}`
    if (this.phase !== 'done' && now >= this.duration) {
      if (this.phase === 'run') this.closeRound()
      this.phase = 'done'
    }
    if (this.phase === 'intro' && now >= this.phaseStart + INTRO) {
      this.phase = 'run'
      this.runStart = this.phaseStart + INTRO
      this.phaseStart = this.runStart
    }
    if (this.phase === 'run' && (now >= this.deadline || (this.allPressed() && now >= this.lastPressSeen + ALL_PRESSED_DELAY))) {
      this.closeRound()
      this.phase = 'reveal'
      this.phaseStart = now
    }
    if (this.phase === 'reveal' && now >= this.phaseStart + REVEAL) {
      if (this.round + 1 >= this.rounds) this.phase = 'done'
      else {
        this.round += 1
        this.beginRound(now)
      }
    }
    return before !== `${this.phase}:${this.round}`
  }

  private closeRound() {
    this.entries.forEach((list) => {
      if (list[this.round] === undefined) list[this.round] = { diff: null, error: MISS }
    })
  }

  /**
   * pressAt：按下的遊戲時間（由伺服器時鐘換算）；now：現在遊戲時間。回傳該輪誤差或 null（不算）
   * 公布階段才收到、但按下時間在期限內的（網路延遲），仍補記成績。
   */
  press(id: string, pressAt: number, now: number): number | null {
    const list = this.entries.get(id)
    if (!list) return null
    if (this.phase !== 'run' && this.phase !== 'reveal') return null
    if (this.pressedThisRound(id)) return null
    if (pressAt < this.runStart || pressAt > this.deadline) return null
    const diff = r2(pressAt - this.runStart - this.target)
    list[this.round] = { diff, error: Math.abs(diff) }
    this.lastPressSeen = now
    return Math.abs(diff)
  }

  isOver(now: number) {
    return this.phase === 'done' || now >= this.duration
  }

  total(id: string) {
    const list = this.entries.get(id) ?? []
    let sum = 0
    for (let i = 0; i < this.rounds; i++) sum += list[i]?.error ?? MISS
    return r2(sum)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.ids.forEach((id) => (out[id] = this.total(id)))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.ids.forEach((id) => (out[id] = `總誤差 ${this.total(id).toFixed(2)} 秒`))
    return out
  }
}

/** 顯示用：「早 0.32 秒」「晚 1.05 秒」「沒按」 */
export function describeDiff(e: RoundEntry | undefined, scale = 1) {
  if (!e || e.diff === null) return `沒按（+${realSeconds(MISS, scale)} 秒）`
  if (e.diff === 0) return '分毫不差！'
  return `${e.diff < 0 ? '早' : '晚'} ${realSeconds(Math.abs(e.diff), scale).toFixed(2)} 秒`
}
