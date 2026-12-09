/**
 * 029 射飛鏢：純規則，不碰畫面。
 * - 每人 DARTS 鏢。按住時準心沿利薩如曲線晃動，軌跡只由「按住了多久」決定（每人相同，以按下時刻為起點）；
 *   第 k 鏢的相位偏移所有人共用（由回合種子決定），所以每鏢不一樣但對每個人公平。
 * - 按住越久晃動半徑越小（越穩），超過 STEADY_MS 手開始抖，越抖越大。
 * - 放開時準心位置就是落點；依環數得分。座標以鏢靶半徑為 1。
 * - 原始分數：5 鏢總分。
 */
export const DARTS = 5
export const STEADY_MS = 3000

/** 由內到外：半徑上限與分數 */
export const RINGS: { r: number; points: number }[] = [
  { r: 0.08, points: 50 },
  { r: 0.18, points: 25 },
  { r: 0.4, points: 20 },
  { r: 0.6, points: 15 },
  { r: 0.8, points: 10 },
  { r: 1.0, points: 5 },
]

export interface Point {
  x: number
  y: number
}

export interface Dart extends Point {
  points: number
  heldMs: number
}

export interface Thrower {
  darts: Dart[]
  /** 按下時刻（伺服器時鐘 ms）；null = 沒在按 */
  pressAt: number | null
}

const OMEGA = 2 * Math.PI * 0.45 // 基本角速度（rad/s）

/** 按住 heldMs 後的晃動半徑 */
export function wobbleRadius(heldMs: number): number {
  const t = Math.max(0, heldMs) / 1000
  const steady = STEADY_MS / 1000
  if (t <= steady) return 0.2 + 0.75 * Math.exp(-t / 0.9)
  const base = 0.2 + 0.75 * Math.exp(-steady / 0.9)
  return Math.min(1.4, base + 0.3 * (t - steady))
}

/** 第 dart 鏢、按住 heldMs 時的準心位置（phases：每鏢的共用相位） */
export function aimAt(heldMs: number, phase: [number, number]): Point {
  const t = Math.max(0, heldMs) / 1000
  const a = wobbleRadius(heldMs)
  let x = a * Math.sin(3 * OMEGA * t + phase[0])
  let y = a * Math.sin(2 * OMEGA * t + phase[1])
  const over = t - STEADY_MS / 1000
  if (over > 0) {
    // 手抖：高頻小抖動，越久越大
    const s = Math.min(0.25, 0.08 * over)
    x += s * Math.sin(37 * t + 1.3)
    y += s * Math.sin(29 * t + 0.4)
  }
  return { x, y }
}

export function ringPoints(p: Point): number {
  const d = Math.hypot(p.x, p.y)
  for (const ring of RINGS) if (d <= ring.r) return ring.points
  return 0
}

export class DartThrowLogic {
  throwers = new Map<string, Thrower>()
  /** 每一鏢的共用相位 */
  readonly phases: [number, number][]

  constructor(
    ids: string[],
    readonly duration: number,
    random: () => number = Math.random,
    readonly dartCount = DARTS,
  ) {
    ids.forEach((id) => this.throwers.set(id, { darts: [], pressAt: null }))
    this.phases = Array.from({ length: this.dartCount }, () => [random() * Math.PI * 2, random() * Math.PI * 2] as [number, number])
  }

  /** 目前這鏢的相位（丟完了就回傳最後一鏢的） */
  phaseFor(id: string): [number, number] {
    const t = this.throwers.get(id)
    const k = Math.min(this.dartCount - 1, t ? t.darts.length : 0)
    return this.phases[k]
  }

  press(id: string, atMs: number, gameTime: number): boolean {
    const t = this.throwers.get(id)
    if (!t || this.isOver(gameTime) || t.darts.length >= this.dartCount || t.pressAt !== null) return false
    t.pressAt = atMs
    return true
  }

  /** 放開出手；回傳這鏢（沒在按或已結束回傳 null） */
  release(id: string, atMs: number, gameTime: number): Dart | null {
    const t = this.throwers.get(id)
    if (!t || t.pressAt === null) return null
    const heldMs = Math.max(0, atMs - t.pressAt)
    const phase = this.phaseFor(id)
    t.pressAt = null
    if (this.isOver(gameTime) || t.darts.length >= this.dartCount) return null
    const p = aimAt(heldMs, phase)
    const dart: Dart = { ...p, points: ringPoints(p), heldMs }
    t.darts.push(dart)
    return dart
  }

  /** 斷線：取消正在瞄準的這鏢（不出手） */
  cancel(id: string) {
    const t = this.throwers.get(id)
    if (t) t.pressAt = null
  }

  total(id: string) {
    return (this.throwers.get(id)?.darts ?? []).reduce((s, d) => s + d.points, 0)
  }

  isOver(gameTime: number) {
    if (gameTime >= this.duration) return true
    return [...this.throwers.values()].every((t) => t.darts.length >= this.dartCount)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.throwers.forEach((_t, id) => (out[id] = this.total(id)))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.throwers.forEach((t, id) => (out[id] = `${this.total(id)} 分（${t.darts.length}/${this.dartCount} 鏢）`))
    return out
  }
}
