/**
 * 031 拔蘿蔔：純規則，不碰畫面。
 * - 每人一排 RADISHES 根蘿蔔，依序拔。第 k 根的張力上升速度（%/秒）所有人共用（由回合種子決定），每根不同。
 * - 放開時的張力 = 按住時長 × 速度（用輸入時間差計算，抵消網路延遲）：
 *   - < GREEN_LO：太早放開，蘿蔔縮回去，同一根可以重拉
 *   - GREEN_LO～GREEN_HI：拔起來！記下與綠區中心的誤差
 *   - GREEN_HI～100：拉太猛滑手，同一根可以重拉
 *   - > 100：繩子斷了，這根失敗，換下一根
 * - 按住超過斷線點 + BREAK_GRACE_MS 還沒收到放開，主畫面直接判定繩斷（避免卡住）
 * - 原始分數：拔起數 × 100 − 綠區中心誤差總和（誤差最多 7.5/根，不會跨過拔起數的差距）
 */
export const RADISHES = 5
export const GREEN_LO = 70
export const GREEN_HI = 85
export const GREEN_MID = (GREEN_LO + GREEN_HI) / 2
export const BREAK_GRACE_MS = 300

export type PullOutcome = 'pulled' | 'early' | 'slip' | 'broken'

export interface Puller {
  /** 目前在拔第幾根（0 起算；= RADISHES 表示拔完） */
  index: number
  results: ('pulled' | 'broken')[]
  errorSum: number
  pressAt: number | null
  attempts: number
}

export class RadishPullLogic {
  pullers = new Map<string, Puller>()
  /** 每根蘿蔔的張力速度（%/秒） */
  readonly rates: number[]

  constructor(
    ids: string[],
    readonly duration: number,
    random: () => number = Math.random,
    readonly radishCount = RADISHES,
  ) {
    ids.forEach((id) => this.pullers.set(id, { index: 0, results: [], errorSum: 0, pressAt: null, attempts: 0 }))
    this.rates = Array.from({ length: this.radishCount }, () => Math.round(40 + random() * 35))
  }

  rateFor(id: string) {
    const p = this.pullers.get(id)
    return this.rates[Math.min(this.radishCount - 1, p ? p.index : 0)]
  }

  /** 按住 heldMs 後的張力（%） */
  tension(id: string, heldMs: number) {
    return (Math.max(0, heldMs) / 1000) * this.rateFor(id)
  }

  /** 從張力 0 到斷掉需要按住的毫秒數 */
  breakMs(id: string) {
    return (100 / this.rateFor(id)) * 1000
  }

  done(id: string) {
    const p = this.pullers.get(id)
    return !p || p.index >= this.radishCount
  }

  press(id: string, atMs: number, gameTime: number): boolean {
    const p = this.pullers.get(id)
    if (!p || this.isOver(gameTime) || p.index >= this.radishCount || p.pressAt !== null) return false
    p.pressAt = atMs
    return true
  }

  /** 放開；回傳結果與張力（沒在按回傳 null） */
  release(id: string, atMs: number, gameTime: number): { outcome: PullOutcome; tension: number } | null {
    const p = this.pullers.get(id)
    if (!p || p.pressAt === null) return null
    const t = this.tension(id, atMs - p.pressAt)
    p.pressAt = null
    if (this.isOver(gameTime) || p.index >= this.radishCount) return null
    return { outcome: this.resolve(p, t), tension: t }
  }

  /** 主畫面每格呼叫：按太久沒放開就判繩斷。回傳斷掉的張力或 null */
  checkOverhold(id: string, nowMs: number): number | null {
    const p = this.pullers.get(id)
    if (!p || p.pressAt === null || p.index >= this.radishCount) return null
    const held = nowMs - p.pressAt
    if (held <= this.breakMs(id) + BREAK_GRACE_MS) return null
    const t = this.tension(id, held)
    p.pressAt = null
    this.resolve(p, t)
    return t
  }

  private resolve(p: Puller, t: number): PullOutcome {
    p.attempts++
    if (t > 100) {
      p.results.push('broken')
      p.index++
      return 'broken'
    }
    if (t < GREEN_LO) return 'early'
    if (t > GREEN_HI) return 'slip'
    p.results.push('pulled')
    p.errorSum += Math.abs(t - GREEN_MID)
    p.index++
    return 'pulled'
  }

  /** 斷線：放掉繩子（不判定） */
  cancel(id: string) {
    const p = this.pullers.get(id)
    if (p) p.pressAt = null
  }

  pulled(id: string) {
    return (this.pullers.get(id)?.results ?? []).filter((r) => r === 'pulled').length
  }

  isOver(gameTime: number) {
    if (gameTime >= this.duration) return true
    return [...this.pullers.values()].every((p) => p.index >= this.radishCount)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.pullers.forEach((p, id) => {
      out[id] = Math.round((this.pulled(id) * 100 - p.errorSum) * 100) / 100
    })
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.pullers.forEach((p, id) => {
      const n = this.pulled(id)
      out[id] = n ? `${n} 根（誤差 ${p.errorSum.toFixed(1)}%）` : '0 根'
    })
    return out
  }
}
