export interface FrameStats {
  /** 平均每秒畫面數（總張數 ÷ 總時間） */
  fps: number
  /** 最慢 1% 畫面的平均，換算成每秒畫面數 */
  low1: number
  worstMs: number
  /** 超過 25 ms（低於 40 fps）的畫面比例 */
  slowPct: number
}

/** intervals：相鄰兩張畫面的間隔（毫秒）。 */
export function frameStats(intervals: readonly number[]): FrameStats {
  if (!intervals.length) return { fps: 0, low1: 0, worstMs: 0, slowPct: 0 }
  const sorted = [...intervals].sort((a, b) => b - a)
  const slowest = sorted.slice(0, Math.max(1, Math.ceil(sorted.length / 100)))
  const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
  const r = (n: number) => Math.round(n * 10) / 10
  return {
    fps: r(1000 / mean(intervals)),
    low1: r(1000 / mean(slowest)),
    worstMs: r(sorted[0]),
    slowPct: r((sorted.filter((ms) => ms > 25).length / sorted.length) * 100),
  }
}
