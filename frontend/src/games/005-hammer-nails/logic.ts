/**
 * 005 敲釘子：純規則，不碰畫面。
 * - 每人一次一根釘子，露出高度 NAIL_HEIGHT
 * - 每次揮動敲入量 = BASE_DRIVE + power * POWER_DRIVE（power 夾在 0～1）
 * - 剩餘高度 ≤ 0 時看最後一下的超出量（敲入量 - 敲之前的剩餘高度）：
 *   超出 > BEND_MARGIN → 敲彎，這根不算，換下一根並進入冷卻（冷卻由畫面層用 ctx.after 解除）
 *   否則釘平 +1；超出 ≤ PERFECT_MARGIN 為「完美」再 +0.5
 * - 同一人兩次揮動間隔 < MIN_GAP_MS 不算（防回彈）
 * - 原始分數 = 釘平數 + 完美加分 + 極小的「敲擊次數少」加成（只用來分同分，最多 0.001）
 */
export const NAIL_HEIGHT = 100
export const BASE_DRIVE = 12
export const POWER_DRIVE = 48
export const BEND_MARGIN = 25
export const PERFECT_MARGIN = 8
export const PERFECT_BONUS = 0.5
export const MIN_GAP_MS = 250
export const BEND_COOLDOWN = 1 // 秒

export interface Board {
  remaining: number // 目前這根釘子露出的高度
  flush: number // 釘平數
  perfect: number // 完美數
  bent: number // 敲彎數
  hits: number // 總敲擊次數（算數的）
  lastSwingAt: number // ms
  cooling: boolean // 敲彎後的冷卻中
}

export type HitResult =
  | { kind: 'ignored' }
  | { kind: 'hit'; drive: number; remaining: number }
  | { kind: 'flush'; drive: number; overshoot: number; perfect: boolean }
  | { kind: 'bent'; drive: number; overshoot: number }

export function driveAmount(power: number) {
  const p = Number.isFinite(power) ? Math.max(0, Math.min(1, power)) : 0
  // 四捨五入到 1e-6，避免浮點誤差讓「剛好 25」變成敲彎
  return Math.round((BASE_DRIVE + p * POWER_DRIVE) * 1e6) / 1e6
}

export class HammerNailsLogic {
  boards = new Map<string, Board>()

  constructor(
    ids: string[],
    readonly duration: number,
    readonly perfectMargin = PERFECT_MARGIN,
  ) {
    ids.forEach((id) =>
      this.boards.set(id, { remaining: NAIL_HEIGHT, flush: 0, perfect: 0, bent: 0, hits: 0, lastSwingAt: -Infinity, cooling: false }),
    )
  }

  /** atMs：輸入時間（伺服器時鐘 ms）；gameTime：目前遊戲時間（秒） */
  swing(id: string, power: number, atMs: number, gameTime: number): HitResult {
    const b = this.boards.get(id)
    if (!b || b.cooling || this.isOver(gameTime)) return { kind: 'ignored' }
    if (atMs - b.lastSwingAt < MIN_GAP_MS) return { kind: 'ignored' }
    b.lastSwingAt = atMs
    b.hits += 1
    const drive = driveAmount(power)
    const before = b.remaining
    const after = Math.round((before - drive) * 1e6) / 1e6
    if (after > 0) {
      b.remaining = after
      return { kind: 'hit', drive, remaining: after }
    }
    const overshoot = Math.round((drive - before) * 1e6) / 1e6
    b.remaining = NAIL_HEIGHT
    if (overshoot > BEND_MARGIN) {
      b.bent += 1
      b.cooling = true
      return { kind: 'bent', drive, overshoot }
    }
    const perfect = overshoot <= this.perfectMargin
    b.flush += 1
    if (perfect) b.perfect += 1
    return { kind: 'flush', drive, overshoot, perfect }
  }

  /** 冷卻結束（畫面層用 ctx.after(BEND_COOLDOWN) 呼叫） */
  endCooldown(id: string) {
    const b = this.boards.get(id)
    if (b) b.cooling = false
  }

  isOver(gameTime: number) {
    return gameTime >= this.duration
  }

  /** 剩餘高度百分比（0～100） */
  percentLeft(id: string) {
    const b = this.boards.get(id)
    return b ? Math.round((b.remaining / NAIL_HEIGHT) * 100) : 0
  }

  /** 手機提示：剩下多少、建議力道 */
  hint(id: string) {
    const b = this.boards.get(id)
    if (!b) return ''
    if (b.cooling) return '🔧 釘子彎了！換新的…'
    const pct = this.percentLeft(id)
    const r = b.remaining
    let advice: string
    if (r <= BASE_DRIVE + this.perfectMargin) advice = '輕輕一下就好！'
    else if (r <= BASE_DRIVE + POWER_DRIVE * 0.4) advice = '輕一點！'
    else if (r <= BASE_DRIVE + POWER_DRIVE) advice = '中等力道收尾！'
    else advice = '可以用力敲！'
    return `剩下 ${pct}%，${advice}`
  }

  baseScore(id: string) {
    const b = this.boards.get(id)
    return b ? b.flush + b.perfect * PERFECT_BONUS : 0
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.boards.forEach((b, id) => {
      const tie = (1000 - Math.min(b.hits, 999)) / 1e6 // 敲越少越高，最多 0.001，不會蓋過 0.5 的差距
      out[id] = Math.round((this.baseScore(id) + tie) * 1e6) / 1e6
    })
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.boards.forEach((b, id) => {
      out[id] = `釘平 ${b.flush} 根（完美 ${b.perfect}）・敲 ${b.hits} 下`
    })
    return out
  }
}
