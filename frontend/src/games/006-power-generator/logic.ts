/**
 * 006 發電大賽：純規則，不碰畫面。
 * - 手機 crank 模式送累計順時針弧度 angle（單調遞增、連續輸入會被合併），用「這次 − 上次」算增量
 * - 每轉一圈（2π）= KJ_PER_TURN kJ
 * - 防作弊：單次增量上限 = 與上一筆輸入的間隔秒數 × MAX_TURNS_PER_SEC 圈，超過的部分捨去
 * - angle 變小（手機重新整理、計數歸零）或斷線後的第一筆只當作新基準，不加分
 * - 超過 IDLE_MS 沒有「有轉動」的輸入（心跳只會重送同一個 angle）→ 轉速歸零
 * - 原始分數 = 總電量（kJ，取 1 位小數）
 */
export const TAU = Math.PI * 2
export const KJ_PER_TURN = 10
export const MAX_TURNS_PER_SEC = 4
export const IDLE_MS = 500
/** 燈泡塔：每座 BULBS 顆，每 KJ_PER_BULB kJ 點亮一顆 */
export const BULBS = 20
export const KJ_PER_BULB = 25

export interface Generator {
  energy: number // kJ
  lastAngle: number | null // 上一筆的累計弧度；null = 下一筆只當基準
  lastAt: number | null // 上一筆輸入時間（伺服器時鐘 ms）
  lastSpinAt: number // 最近一次真的有轉動的輸入時間（ms）
  rate: number // 轉速（圈/秒，已平滑）
}

export class PowerLogic {
  gens = new Map<string, Generator>()

  constructor(
    ids: string[],
    readonly duration: number,
    readonly energyPerTurn = KJ_PER_TURN,
  ) {
    ids.forEach((id) => this.gens.set(id, { energy: 0, lastAngle: 0, lastAt: null, lastSpinAt: -Infinity, rate: 0 }))
  }

  /** 開始計時：把每台發電機的計時起點設為 startMs（之後第一筆輸入的上限從這裡算） */
  begin(startMs: number) {
    this.gens.forEach((g) => {
      if (g.lastAt === null) g.lastAt = startMs
    })
  }

  /**
   * 收到一筆 crank 輸入。angle：累計弧度；atMs：輸入時間（伺服器時鐘 ms）；gameTime：遊戲時間（秒）。
   * 回傳這筆實際計入的電量（kJ）。
   */
  crank(id: string, angle: number, atMs: number, gameTime: number): number {
    const g = this.gens.get(id)
    if (!g || this.isOver(gameTime) || !Number.isFinite(angle) || !Number.isFinite(atMs)) return 0
    if (g.lastAngle === null || g.lastAt === null || angle < g.lastAngle) {
      // 新基準（斷線重連、手機重整後角度歸零、或還沒開始計時）
      g.lastAngle = angle
      g.lastAt = atMs
      return 0
    }
    const delta = angle - g.lastAngle
    const elapsed = Math.max(0, (atMs - g.lastAt) / 1000)
    const counted = Math.min(delta, elapsed * MAX_TURNS_PER_SEC * TAU)
    g.lastAngle = angle // 超過上限的部分直接捨去
    if (atMs > g.lastAt) g.lastAt = atMs
    if (counted <= 0) return 0
    const kj = (counted / TAU) * this.energyPerTurn
    g.energy += kj
    const inst = elapsed > 0 ? counted / TAU / elapsed : 0
    // 距離上次轉動太久就直接用這次的速度，否則平滑
    g.rate = atMs - g.lastSpinAt > IDLE_MS ? inst : g.rate * 0.5 + inst * 0.5
    g.lastSpinAt = atMs
    return kj
  }

  /** 目前轉速（圈/秒）；nowMs 為伺服器時鐘，超過 IDLE_MS 沒轉動就是 0 */
  speed(id: string, nowMs: number): number {
    const g = this.gens.get(id)
    if (!g || nowMs - g.lastSpinAt > IDLE_MS) return 0
    return g.rate
  }

  /** 斷線：轉速歸零，重連後第一筆只當新基準 */
  disconnect(id: string) {
    const g = this.gens.get(id)
    if (!g) return
    g.rate = 0
    g.lastSpinAt = -Infinity
    g.lastAngle = null
  }

  isOver(gameTime: number) {
    return gameTime >= this.duration
  }

  energyOf(id: string) {
    return round1(this.gens.get(id)?.energy ?? 0)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.gens.forEach((g, id) => (out[id] = round1(g.energy)))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.gens.forEach((g, id) => (out[id] = `${round1(g.energy).toFixed(1)} kJ`))
    return out
  }

  /** 目前領先者（電量最高且 > 0；同分都算） */
  leaders(): string[] {
    let best = 0
    this.gens.forEach((g) => (best = Math.max(best, round1(g.energy))))
    if (best <= 0) return []
    return [...this.gens].filter(([, g]) => round1(g.energy) === best).map(([id]) => id)
  }
}

export function round1(v: number) {
  return Math.round(v * 10) / 10
}

/** 電量對應點亮幾顆燈泡（0..BULBS） */
export function bulbsLit(energy: number) {
  return Math.max(0, Math.min(BULBS, Math.floor(energy / KJ_PER_BULB)))
}
