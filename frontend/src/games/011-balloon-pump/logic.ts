/**
 * 011 氣球打氣：純規則，不碰畫面。
 * - 每按一下打一次氣，氣球大小增加 2～4%；每次增加量來自同一條序列（第 n 下大家加的量一樣），公平
 * - 目標區間 TARGET_LOW～TARGET_HIGH；超過 100% 就爆掉，之後的按壓都不算
 * - 玩家自己判斷停手，時間到才結算（全員都爆掉則提早結束）
 * - 原始分數：100 − |95 − 大小|（最低 0），爆掉 = 0；越接近 95 越高
 */
export const TARGET_LOW = 80
export const TARGET_HIGH = 95
export const BEST = 95
export const POP_AT = 100
export const MIN_GAP_MS = 60
export const MAX_PUMPS = 80 // 4% × 80 早就爆了，序列長度足夠

export interface Balloon {
  pumps: number
  size: number // 0～100+（%）
  popped: boolean
  lastPressAt: number
}

/** 用亂數產生共用的打氣量序列（每下 2～4%，取到 0.1） */
export function makeIncrements(random: () => number, n = MAX_PUMPS, pumpFactor = 1): number[] {
  return Array.from({ length: n }, () => Math.round((2 + random() * 2) * pumpFactor * 10) / 10)
}

export function scoreFor(b: Balloon): number {
  if (b.popped) return 0
  return Math.max(0, Math.round((100 - Math.abs(BEST - b.size)) * 10) / 10)
}

export class BalloonLogic {
  balloons = new Map<string, Balloon>()

  constructor(
    ids: string[],
    readonly duration: number,
    readonly increments: number[],
  ) {
    ids.forEach((id) => this.balloons.set(id, { pumps: 0, size: 0, popped: false, lastPressAt: -Infinity }))
  }

  /** atMs：輸入時間（伺服器時鐘毫秒）；gameTime：遊戲秒數。回傳是否算數 */
  press(id: string, atMs: number, gameTime: number): boolean {
    const b = this.balloons.get(id)
    if (!b || b.popped || this.isOver(gameTime)) return false
    if (atMs - b.lastPressAt < MIN_GAP_MS) return false
    b.lastPressAt = atMs
    const inc = this.increments[b.pumps % this.increments.length]
    b.pumps += 1
    b.size = Math.round((b.size + inc) * 10) / 10
    if (b.size > POP_AT) b.popped = true
    return true
  }

  inTarget(id: string) {
    const b = this.balloons.get(id)
    return !!b && !b.popped && b.size >= TARGET_LOW && b.size <= TARGET_HIGH
  }

  isOver(gameTime: number) {
    if (gameTime >= this.duration) return true
    return [...this.balloons.values()].every((b) => b.popped)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.balloons.forEach((b, id) => (out[id] = scoreFor(b)))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.balloons.forEach((b, id) => {
      out[id] = b.popped ? `💥 爆掉（${b.pumps} 下）` : `${b.size.toFixed(1)}%（${b.pumps} 下）`
    })
    return out
  }
}
