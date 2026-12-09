/**
 * 012 西部快槍手：純規則，不碰畫面。
 * - 共 ROUNDS 輪，所有人同時對決。每輪先「預備」等 2～5 秒（亂數），然後出現「拔槍！」
 * - 信號前揮動 = 偷跑，該輪出局；信號後第一次揮動記下反應時間（輸入時間 − 信號時間，伺服器時鐘 ms）
 * - 全員都反應／出局，或信號後 DRAW_WINDOW 秒，該輪結束；顯示結果 RESULT_SHOW 秒後進下一輪
 * - 每輪計分：最快 3 分、第二快 2 分、其餘有反應的 1 分；偷跑或沒反應 0 分
 * - 原始分數 = 總分 + 同分比較用的小數（總反應時間越短越高；沒反應或偷跑的輪以 DRAW_WINDOW 計）
 */
export const ROUNDS = 5
export const MIN_WAIT = 2
export const MAX_WAIT = 5
export const DRAW_WINDOW = 1.5 // 秒
export const RESULT_SHOW = 1.2 // 秒
/** 5 輪等待總和上限，確保 30 秒內一定比得完 */
export const WAIT_BUDGET = 15
/** 替代操作：控制器 0.9 秒蓄滿，力道 = 按住秒數 / 0.9 */
export const FALLBACK_FULL_MS = 900
/** 力道只有兩位小數，換算按住時間有誤差，給一點寬容 */
export const HOLD_TOLERANCE_MS = 30
export const POINTS = [3, 2] // 之後有反應的都是 1 分

export type Phase = 'wait' | 'draw' | 'result' | 'done'
export type RoundOutcome = { kind: 'react'; ms: number; rank: number; points: number } | { kind: 'false-start' } | { kind: 'miss' }

/** 依亂數產生每輪等待秒數（2～5 秒），總和超過預算時等比例壓縮超出 2 秒的部分 */
/** 從替代操作的力道估計按住多久（ms）；體感揮動回傳 0 */
export function fallbackHoldMs(data: { power?: number; fallback?: boolean } | undefined): number {
  if (!data?.fallback) return 0
  const p = Math.max(0, Math.min(1, Number(data.power) || 0))
  return p * FALLBACK_FULL_MS
}

export function makeWaits(random: () => number, rounds = ROUNDS, budget = WAIT_BUDGET): number[] {
  const waits = Array.from({ length: rounds }, () => MIN_WAIT + random() * (MAX_WAIT - MIN_WAIT))
  const sum = waits.reduce((a, b) => a + b, 0)
  const base = MIN_WAIT * rounds
  if (sum > budget && sum > base) {
    const k = Math.max(0, budget - base) / (sum - base)
    return waits.map((w) => MIN_WAIT + (w - MIN_WAIT) * k)
  }
  return waits
}

interface Gunslinger {
  points: number
  totalMs: number
  /** 本輪狀態 */
  falseStart: boolean
  reactMs: number | null
  history: RoundOutcome[]
}

export class QuickDrawLogic {
  players = new Map<string, Gunslinger>()
  round = 0 // 0-based
  phase: Phase = 'wait'
  /** 目前階段開始的遊戲時間（秒） */
  phaseStart = 0
  /** 本輪「拔槍！」出現的伺服器時間（ms） */
  signalMs = 0
  /** 上一輪結束時的結果（給畫面用） */
  lastResults: Record<string, RoundOutcome> = {}

  constructor(
    ids: string[],
    readonly waits: number[],
    readonly duration: number,
  ) {
    ids.forEach((id) => this.players.set(id, { points: 0, totalMs: 0, falseStart: false, reactMs: null, history: [] }))
  }

  get rounds() {
    return this.waits.length
  }

  get currentWait() {
    return this.waits[this.round] ?? MIN_WAIT
  }

  /**
   * 推進階段。gameTime：遊戲時間（秒）；serverMs：伺服器時鐘（ms），用來記信號時間。
   * 回傳這一格發生的階段轉換（給畫面播音效），沒有則 null。
   */
  tick(gameTime: number, serverMs: number): Phase | null {
    if (this.phase === 'done') return null
    if (gameTime >= this.duration) {
      if (this.phase === 'draw') this.closeRound()
      this.phase = 'done'
      return 'done'
    }
    const t = gameTime - this.phaseStart
    if (this.phase === 'wait' && t >= this.currentWait) {
      this.phase = 'draw'
      this.phaseStart = gameTime
      this.signalMs = serverMs
      return 'draw'
    }
    if (this.phase === 'draw' && (t >= DRAW_WINDOW || this.everyoneDone())) {
      this.closeRound()
      this.phase = 'result'
      this.phaseStart = gameTime
      return 'result'
    }
    if (this.phase === 'result' && t >= RESULT_SHOW) {
      this.round += 1
      if (this.round >= this.rounds) {
        this.phase = 'done'
        return 'done'
      }
      this.players.forEach((p) => {
        p.falseStart = false
        p.reactMs = null
      })
      this.phase = 'wait'
      this.phaseStart = gameTime
      return 'wait'
    }
    return null
  }

  /**
   * 玩家揮動。atMs：輸入發生的伺服器時間。
   * holdMs：替代操作（按住蓄力放開）按住的時間；按下的瞬間早於信號一樣算偷跑（防止先按住等信號）。
   * 回傳 'false-start' | 'react' | null（不算）
   */
  swing(id: string, atMs: number, holdMs = 0): 'false-start' | 'react' | null {
    const p = this.players.get(id)
    if (!p || p.falseStart || p.reactMs !== null) return null
    const pressedAt = atMs - Math.max(0, holdMs - HOLD_TOLERANCE_MS)
    if (this.phase === 'wait' || (this.phase === 'draw' && pressedAt < this.signalMs)) {
      p.falseStart = true
      return 'false-start'
    }
    if (this.phase !== 'draw') return null
    p.reactMs = atMs - this.signalMs
    return 'react'
  }

  private everyoneDone() {
    return [...this.players.values()].every((p) => p.falseStart || p.reactMs !== null)
  }

  private closeRound() {
    const reacted = [...this.players.entries()].filter(([, p]) => !p.falseStart && p.reactMs !== null).sort((a, b) => a[1].reactMs! - b[1].reactMs!)
    const results: Record<string, RoundOutcome> = {}
    let rank = 0
    let prevMs = -1
    let prevRank = 0
    reacted.forEach(([id, p], i) => {
      // 反應時間完全相同就同名次、同分
      rank = p.reactMs === prevMs ? prevRank : i
      prevMs = p.reactMs!
      prevRank = rank
      const points = POINTS[rank] ?? 1
      p.points += points
      p.totalMs += p.reactMs!
      results[id] = { kind: 'react', ms: p.reactMs!, rank: rank + 1, points }
      p.history.push(results[id])
    })
    this.players.forEach((p, id) => {
      if (results[id]) return
      const o: RoundOutcome = p.falseStart ? { kind: 'false-start' } : { kind: 'miss' }
      p.totalMs += DRAW_WINDOW * 1000
      results[id] = o
      p.history.push(o)
    })
    this.lastResults = results
  }

  isOver() {
    return this.phase === 'done'
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    const worst = this.rounds * DRAW_WINDOW * 1000 + 1
    this.players.forEach((p, id) => {
      const tie = Math.max(0, Math.min(0.999, 1 - p.totalMs / worst))
      out[id] = Math.round((p.points + tie) * 10000) / 10000
    })
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.players.forEach((p, id) => {
      const fs = p.history.filter((h) => h.kind === 'false-start').length
      out[id] = `${p.points} 分・總反應 ${(p.totalMs / 1000).toFixed(2)} 秒${fs ? `・偷跑 ${fs} 次` : ''}`
    })
    return out
  }
}
