/**
 * 002 快手釣魚：純規則，不碰畫面。
 * - 共 ROUNDS 輪。每輪先「等待」WAIT_MIN～WAIT_MAX 秒（同一輪所有人相同，由 random 決定），然後出現「！」
 * - 「！」出現前按（或反應 < FALSE_START_MS，視為偷跑）= 嚇跑魚，本輪 0 分、鎖到下一輪
 * - 「！」出現後第一下的反應時間 = 輸入時間（伺服器時鐘 ms）− 信號時間；超過 WINDOW_MS 算沒釣到
 * - 每輪依反應時間排名：最快 5 分、第二 3 分、其他有釣到 1 分（反應時間相同給同分）
 * - 原始分數 = 總分 − 總反應時間 / 100000（同分時總反應時間小者略高）
 */
export const ROUNDS = 5
export const WAIT_MIN = 2
export const WAIT_MAX = 6
export const WINDOW_MS = 1500
export const FALSE_START_MS = 100
/** 信號後多等一下再結算，讓網路慢一點、但在 1.5 秒內按下的輸入也能送到 */
export const GRACE_SEC = 0.35
export const RESULT_SEC = 2
export const RANK_POINTS = [5, 3]
export const CATCH_POINTS = 1

export type Phase = 'wait' | 'bite' | 'result' | 'done'
export type Status = 'none' | 'early' | 'caught' | 'miss'

export interface Entry {
  status: Status
  reaction: number | null // ms
  points: number
}

export interface Total {
  points: number
  fish: number
  totalReaction: number // 有釣到的反應時間總和（ms）
}

export type PressOutcome = 'early' | 'caught' | 'late' | 'ignored'
export type TickEvent = 'bite' | 'result' | 'next' | 'done' | null

export class QuickFishingLogic {
  phase: Phase = 'wait'
  round = 0 // 0 起算
  phaseStart = 0 // 遊戲時間（秒）
  signalMs: number | null = null
  readonly waits: number[]
  entries = new Map<string, Entry>()
  totals = new Map<string, Total>()
  history: Map<string, Entry>[] = []

  constructor(
    readonly ids: string[],
    readonly duration: number,
    random: () => number,
    readonly rounds: number = ROUNDS,
    readonly windowMs: number = WINDOW_MS,
  ) {
    this.waits = Array.from({ length: this.rounds }, () => WAIT_MIN + random() * (WAIT_MAX - WAIT_MIN))
    ids.forEach((id) => this.totals.set(id, { points: 0, fish: 0, totalReaction: 0 }))
    this.resetEntries()
  }

  private resetEntries() {
    this.entries = new Map()
    this.ids.forEach((id) => this.entries.set(id, { status: 'none', reaction: null, points: 0 }))
  }

  /** 開始計時（遊戲時間 gameTime 秒） */
  start(gameTime: number) {
    this.phase = 'wait'
    this.round = 0
    this.phaseStart = gameTime
    this.signalMs = null
    this.resetEntries()
  }

  get currentWait() {
    return this.waits[Math.min(this.round, this.rounds - 1)]
  }

  /** 每幀呼叫。serverMs = 伺服器時鐘現在；轉換到「！」時記成信號時間 */
  tick(gameTime: number, serverMs: number): TickEvent {
    if (this.phase === 'done') return null
    if (gameTime >= this.duration) {
      if (this.phase === 'bite') this.settle()
      this.phase = 'done'
      return 'done'
    }
    const elapsed = gameTime - this.phaseStart
    switch (this.phase) {
      case 'wait':
        if (this.allResolved()) return this.toResult(gameTime) // 全部都偷跑了，直接結算
        if (elapsed >= this.currentWait) {
          this.phase = 'bite'
          this.phaseStart = gameTime
          this.signalMs = serverMs
          return 'bite'
        }
        return null
      case 'bite':
        if (this.allResolved() || elapsed >= this.windowMs / 1000 + GRACE_SEC) return this.toResult(gameTime)
        return null
      case 'result':
        if (elapsed >= RESULT_SEC) {
          this.round += 1
          if (this.round >= this.rounds) {
            this.phase = 'done'
            return 'done'
          }
          this.phase = 'wait'
          this.phaseStart = gameTime
          this.signalMs = null
          this.resetEntries()
          return 'next'
        }
        return null
    }
    return null
  }

  private toResult(gameTime: number): TickEvent {
    this.settle()
    this.phase = 'result'
    this.phaseStart = gameTime
    return 'result'
  }

  private allResolved() {
    return [...this.entries.values()].every((e) => e.status !== 'none')
  }

  /** 依反應時間給分並累計 */
  private settle() {
    const caught = [...this.entries.values()].filter((e) => e.status === 'caught')
    this.entries.forEach((e, id) => {
      if (e.status === 'none') e.status = 'miss'
      if (e.status !== 'caught') return
      const faster = caught.filter((o) => o.reaction! < e.reaction!).length
      e.points = RANK_POINTS[faster] ?? CATCH_POINTS
      const t = this.totals.get(id)!
      t.points += e.points
      t.fish += 1
      t.totalReaction += e.reaction!
    })
    this.history.push(this.entries)
  }

  /** atMs：輸入發生的時間（伺服器時鐘 ms） */
  press(id: string, atMs: number): PressOutcome {
    const e = this.entries.get(id)
    if (!e || e.status !== 'none') return 'ignored'
    if (this.phase === 'wait') {
      e.status = 'early'
      return 'early'
    }
    if (this.phase !== 'bite' || this.signalMs === null) return 'ignored'
    const reaction = Math.round(atMs - this.signalMs)
    if (reaction < FALSE_START_MS) {
      e.status = 'early'
      return 'early'
    }
    if (reaction > this.windowMs) {
      e.status = 'miss'
      return 'late'
    }
    e.status = 'caught'
    e.reaction = reaction
    return 'caught'
  }

  /** 本輪（已結算）最快的人 */
  fastest(): { id: string; reaction: number } | null {
    let best: { id: string; reaction: number } | null = null
    this.entries.forEach((e, id) => {
      if (e.status === 'caught' && (best === null || e.reaction! < best.reaction)) best = { id, reaction: e.reaction! }
    })
    return best
  }

  isOver() {
    return this.phase === 'done'
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.totals.forEach((t, id) => {
      out[id] = Math.round((t.points - t.totalReaction / 100000) * 100000) / 100000
    })
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.totals.forEach((t, id) => {
      out[id] = t.fish > 0 ? `${t.fish} 條魚・平均 ${Math.round(t.totalReaction / t.fish)} ms` : '0 條魚'
    })
    return out
  }
}
