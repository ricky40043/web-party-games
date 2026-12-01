/** 延遲統計：保留最近 N 筆，算 p50/p95/p99（實測值，不做推估） */
export class LatencyStats {
  private buf: number[] = []
  count = 0
  constructor(private size = 2000) {}

  add(ms: number) {
    if (!Number.isFinite(ms)) return
    this.buf.push(ms)
    this.count++
    if (this.buf.length > this.size) this.buf.shift()
  }

  reset() {
    this.buf = []
    this.count = 0
  }

  percentiles() {
    const sorted = this.buf.slice().sort((a, b) => a - b)
    const at = (p: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] : 0)
    return { n: sorted.length, p50: at(50), p95: at(95), p99: at(99), max: sorted[sorted.length - 1] ?? 0 }
  }
}

/** 主畫面量的「手機送出 → 主畫面收到」延遲 */
export const inputLatency = new LatencyStats()
