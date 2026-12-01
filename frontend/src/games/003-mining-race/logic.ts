/**
 * 003 挖礦大賽：純規則，不碰畫面。
 * - 兩顆按鈕 L / R 必須左右交替敲，才算挖一下（同一顆連按不算）
 * - 與上一次「算數」的敲擊間隔小於 MIN_GAP_MS 也不算（擋自動連點與重送）
 * - 每挖一下深度 +1，挖到的那一格若是礦石就加上它的價值
 * - 礦脈用亂數生成一次，所有人共用同一份配置（越深越稀有越值錢）
 * - 原始分數 = 礦石總價值 + 深度 / 1000（同價值時挖得深的略高）
 */
export const MIN_GAP_MS = 45
/** 礦脈總深度：20 秒內即使每 45ms 挖一下也只到 ~445 格，留足餘裕 */
export const VEIN_DEPTH = 600

export type Side = 'L' | 'R'

export interface OreKind {
  value: number
  name: string
  color: string
  glow: string
}

/** 依價值查礦石外觀；0 = 土 */
export const ORES: Record<number, OreKind> = {
  0: { value: 0, name: '土', color: '#8a5a32', glow: '#8a5a32' },
  10: { value: 10, name: '銅', color: '#d9773b', glow: '#ffb07a' },
  25: { value: 25, name: '銀', color: '#c9d3df', glow: '#ffffff' },
  50: { value: 50, name: '金', color: '#ffc12e', glow: '#fff1a8' },
  100: { value: 100, name: '鑽石', color: '#5ee6ff', glow: '#d6faff' },
}

/**
 * 生成礦脈。vein[k] 是深度 k+1（第 k+1 下挖到）那一格的價值。
 * 淺層多半是土和銅；銀從第 10 格、金從第 30 格、鑽石從第 60 格開始出現，越深機率越高。
 */
export function generateVein(random: () => number, depth = VEIN_DEPTH): number[] {
  const vein: number[] = []
  for (let k = 1; k <= depth; k++) {
    const ramp = (from: number, span: number) => Math.max(0, Math.min(1, (k - from) / span))
    const wDiamond = 0.05 * ramp(60, 140)
    const wGold = 0.1 * ramp(30, 90)
    const wSilver = 0.16 * ramp(10, 50)
    const wCopper = 0.3 - 0.12 * ramp(40, 120)
    const r = random()
    let v = 0
    if (r < wDiamond) v = 100
    else if (r < wDiamond + wGold) v = 50
    else if (r < wDiamond + wGold + wSilver) v = 25
    else if (r < wDiamond + wGold + wSilver + wCopper) v = 10
    vein.push(v)
  }
  return vein
}

export interface Miner {
  depth: number
  value: number
  /** 最後一次算數的按鈕；null = 還沒挖過，哪一邊都可以先 */
  lastSide: Side | null
  lastHitAt: number
}

export class MiningLogic {
  miners = new Map<string, Miner>()

  constructor(
    ids: string[],
    readonly duration: number,
    readonly vein: number[],
  ) {
    ids.forEach((id) => this.miners.set(id, { depth: 0, value: 0, lastSide: null, lastHitAt: -Infinity }))
  }

  /** 這位玩家下一下該按哪一邊（null = 都可以） */
  nextSide(id: string): Side | null {
    const m = this.miners.get(id)
    if (!m || m.lastSide === null) return null
    return m.lastSide === 'L' ? 'R' : 'L'
  }

  /**
   * atMs：輸入發生的時間（伺服器時鐘 ms）；gameTime：目前遊戲時間（秒）。
   * 回傳挖到的那一格價值（0 = 土）；不算數時回傳 null。
   */
  hit(id: string, side: string, atMs: number, gameTime: number): number | null {
    const m = this.miners.get(id)
    if (!m || this.isOver(gameTime)) return null
    if (side !== 'L' && side !== 'R') return null
    if (m.lastSide === side) return null
    if (atMs - m.lastHitAt < MIN_GAP_MS) return null
    if (m.depth >= this.vein.length) return null
    m.lastSide = side
    m.lastHitAt = atMs
    const v = this.vein[m.depth]
    m.depth += 1
    m.value += v
    return v
  }

  isOver(gameTime: number) {
    return gameTime >= this.duration
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.miners.forEach((m, id) => {
      out[id] = m.value + m.depth / 1000
    })
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.miners.forEach((m, id) => {
      out[id] = `深度 ${m.depth}・礦石 ${m.value} 元`
    })
    return out
  }
}
