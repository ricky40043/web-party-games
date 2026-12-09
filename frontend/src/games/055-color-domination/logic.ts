/**
 * 055 色塊佔地：純規則，不碰畫面。
 * - 全員共用一張棋盤（2～6 人 6 欄×8 列；7～8 人 8 欄×10 列），格子編號 = row * cols + col
 * - 點空格 → 塗成自己的顏色
 * - 點別人的格子：第一下變「裂痕」，任何非擁有者再點一下就搶過來；擁有者點自己有裂痕的格子可修補
 * - 同一人兩次點擊至少間隔 MIN_GAP_MS（擋連點與亂按）
 * - 偶爾出現 ⭐ 格（STAR_LIFE 秒），先點到的人把它和周圍一圈（最多 9 格）全部變成自己的
 * - 時間到結束，比佔領格數
 */
export const MIN_GAP_MS = 250
export const STAR_LIFE = 4

export function boardSize(players: number) {
  return players >= 7 ? { cols: 8, rows: 10 } : { cols: 6, rows: 8 }
}

export interface Star {
  id: number
  cell: number
  start: number // 遊戲時間（秒）
  end: number
  takenBy: string | null
}

/** ⭐ 出現序列：第 4～7 秒第一顆，之後每 5～8 秒一顆，最後 3 秒不再出 */
export function makeStars(random: () => number, duration: number, cells: number, starSeconds = STAR_LIFE): Star[] {
  const stars: Star[] = []
  let t = 4 + random() * 3
  while (t < duration - 3) {
    stars.push({ id: stars.length, cell: Math.floor(random() * cells), start: t, end: Math.min(duration, t + starSeconds), takenBy: null })
    t += 5 + random() * 3
  }
  return stars
}

export interface Cell {
  owner: string | null
  crack: boolean
}

export type TapKind = 'ignored' | 'paint' | 'crack' | 'steal' | 'repair' | 'own' | 'star'

export interface TapResult {
  kind: TapKind
  /** 這一下改變擁有者的格子 */
  changed: number[]
  /** 失去格子的玩家（用來更新他們手機上的格數） */
  losers: string[]
}

const IGNORED: TapResult = { kind: 'ignored', changed: [], losers: [] }

export class ColorDominationLogic {
  readonly cells: Cell[]
  private lastTapAt = new Map<string, number>()
  readonly ids: Set<string>

  constructor(
    ids: string[],
    readonly cols: number,
    readonly rows: number,
    readonly duration: number,
    readonly stars: Star[] = [],
  ) {
    this.ids = new Set(ids)
    this.cells = Array.from({ length: cols * rows }, () => ({ owner: null, crack: false }))
  }

  /** row/col 轉格子編號；超出棋盤回傳 -1 */
  cellAt(row: number, col: number) {
    if (!Number.isInteger(row) || !Number.isInteger(col)) return -1
    if (row < 0 || col < 0 || row >= this.rows || col >= this.cols) return -1
    return row * this.cols + col
  }

  /** 該時間正在顯示、還沒被拿走的 ⭐ */
  activeStars(t: number) {
    return this.stars.filter((s) => s.takenBy === null && s.start <= t && t < s.end)
  }

  /** 3×3 範圍（貼邊會變少） */
  neighborhood(cell: number) {
    const r0 = Math.floor(cell / this.cols)
    const c0 = cell % this.cols
    const out: number[] = []
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++) {
        const k = this.cellAt(r0 + dr, c0 + dc)
        if (k >= 0) out.push(k)
      }
    return out
  }

  /**
   * atMs：點擊時間（伺服器時鐘 ms，用來擋連點）；at：點擊當下的遊戲時間（判斷 ⭐）；gameTime：目前遊戲時間
   */
  tap(id: string, cell: number, atMs: number, at: number, gameTime: number): TapResult {
    if (!this.ids.has(id) || this.isOver(gameTime)) return IGNORED
    if (!Number.isInteger(cell) || cell < 0 || cell >= this.cells.length) return IGNORED
    if (atMs - (this.lastTapAt.get(id) ?? -Infinity) < MIN_GAP_MS) return IGNORED
    this.lastTapAt.set(id, atMs)

    const star = this.activeStars(at).find((s) => s.cell === cell)
    if (star) {
      star.takenBy = id
      const changed: number[] = []
      const losers = new Set<string>()
      for (const k of this.neighborhood(cell)) {
        const c = this.cells[k]
        c.crack = false
        if (c.owner === id) continue
        if (c.owner) losers.add(c.owner)
        c.owner = id
        changed.push(k)
      }
      return { kind: 'star', changed, losers: [...losers] }
    }

    const c = this.cells[cell]
    if (c.owner === null) {
      c.owner = id
      c.crack = false
      return { kind: 'paint', changed: [cell], losers: [] }
    }
    if (c.owner === id) {
      if (!c.crack) return { kind: 'own', changed: [], losers: [] }
      c.crack = false
      return { kind: 'repair', changed: [], losers: [] }
    }
    if (!c.crack) {
      c.crack = true
      return { kind: 'crack', changed: [], losers: [] }
    }
    const loser = c.owner
    c.owner = id
    c.crack = false
    return { kind: 'steal', changed: [cell], losers: [loser] }
  }

  count(id: string) {
    return this.cells.reduce((n, c) => n + (c.owner === id ? 1 : 0), 0)
  }

  isOver(gameTime: number) {
    return gameTime >= this.duration
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.ids.forEach((id) => (out[id] = this.count(id)))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.ids.forEach((id) => {
      const stars = this.stars.filter((s) => s.takenBy === id).length
      out[id] = `${this.count(id)} 格${stars ? `（⭐×${stars}）` : ''}`
    })
    return out
  }
}

export function cellLabel(cell: number, cols: number) {
  return `${String.fromCharCode(65 + Math.floor(cell / cols))}${(cell % cols) + 1}`
}
