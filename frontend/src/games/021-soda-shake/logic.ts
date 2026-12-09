/**
 * 021 搖搖汽水：純規則，不碰畫面。
 * - 每次搖晃壓力 + SHAKE_BASE + power × SHAKE_POWER（替代操作送固定 power 也一樣算）
 * - 壓力每秒自然下降 LEAK_PER_SEC（不會低於 0）
 * - 壓力超過 BURST 立刻爆開：之後不再變化，分數 0
 * - 時間到時的壓力就是原始分數；安全高區 SAFE_LOW～SAFE_HIGH 只是給玩家看的目標
 * - 同一人兩次搖晃的間隔小於 MIN_GAP_MS 不算（擋重送與自動連點）
 * - 全員爆開或時間到就結束
 */
export const SHAKE_BASE = 2
export const SHAKE_POWER = 4
export const LEAK_PER_SEC = 1
export const BURST = 100
export const SAFE_LOW = 85
export const SAFE_HIGH = 95
export const MIN_GAP_MS = 60

export interface Bottle {
  pressure: number
  burst: boolean
  burstAt: number | null // 遊戲時間（秒）
  shakes: number
  lastShakeAt: number // 毫秒（伺服器時鐘）
}

export type Zone = 'low' | 'mid' | 'safe' | 'danger' | 'burst'

export function zoneOf(b: Pick<Bottle, 'pressure' | 'burst'>): Zone {
  if (b.burst) return 'burst'
  if (b.pressure > SAFE_HIGH) return 'danger'
  if (b.pressure >= SAFE_LOW) return 'safe'
  if (b.pressure >= 50) return 'mid'
  return 'low'
}

export class SodaShakeLogic {
  bottles = new Map<string, Bottle>()

  constructor(
    ids: string[],
    readonly duration: number,
    readonly leakRate = LEAK_PER_SEC,
  ) {
    ids.forEach((id) => this.bottles.set(id, { pressure: 0, burst: false, burstAt: null, shakes: 0, lastShakeAt: -Infinity }))
  }

  /** power：0..1；atMs：輸入時間（伺服器時鐘）；gameTime：遊戲時間（秒）。回傳 'ok' | 'burst' | null（不算） */
  shake(id: string, power: number, atMs: number, gameTime: number): 'ok' | 'burst' | null {
    const b = this.bottles.get(id)
    if (!b || b.burst || this.isOver(gameTime)) return null
    if (atMs - b.lastShakeAt < MIN_GAP_MS) return null
    const p = Number.isFinite(power) ? Math.max(0, Math.min(1, power)) : 0
    b.lastShakeAt = atMs
    b.shakes += 1
    b.pressure += SHAKE_BASE + p * SHAKE_POWER
    if (b.pressure > BURST) {
      b.burst = true
      b.burstAt = gameTime
      return 'burst'
    }
    return 'ok'
  }

  /** 自然洩壓（時間到之後就凍結） */
  tick(dt: number, gameTime: number) {
    if (dt <= 0) return
    const effective = Math.max(0, Math.min(dt, this.duration - (gameTime - dt)))
    if (effective <= 0) return
    this.bottles.forEach((b) => {
      if (b.burst) return
      b.pressure = Math.max(0, b.pressure - this.leakRate * effective)
    })
  }

  isOver(gameTime: number) {
    if (gameTime >= this.duration) return true
    return [...this.bottles.values()].every((b) => b.burst)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.bottles.forEach((b, id) => {
      out[id] = b.burst ? 0 : Math.round(b.pressure * 10) / 10
    })
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.bottles.forEach((b, id) => {
      if (b.burst) out[id] = '💥 爆開了'
      else out[id] = `壓力 ${b.pressure.toFixed(1)}${zoneOf(b) === 'safe' ? '（安全高區）' : ''}`
    })
    return out
  }
}
