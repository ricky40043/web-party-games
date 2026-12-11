/**
 * 043 刮刮樂：純規則，不碰畫面。
 * - 共 ROUNDS 題；每題每人一張 3×3 刮刮卡（圖案位置每人不同，偷看別人的卡沒用），題目：找出某個圖案
 * - 手機觸控板整面對應到自己的卡：拖曳（drag down=1）沿路徑刮開半徑 BRUSH 的圓
 * - 確認＝「點一下」：手指按下（tap）到放開（drag down=0）移動不超過 TAP_MOVE。
 *   控制器每次按下都會先送 tap，所以拖曳刮卡的那一筆不算確認
 * - 確認的格子（按下之前）刮開不到 MIN_REVEAL 視為還在刮，不算答；點對依先後得 POINTS，點錯鎖 WRONG_LOCK 秒
 * - 全員找到或 ROUND_TIME 秒到 → 全部翻開 REVEAL_TIME 秒 → 下一題；原始分數 = 總分
 */
export const ROUNDS = 5
export const ROUND_TIME = 5.2
export const REVEAL_TIME = 0.6
export const WRONG_LOCK = 2
export const POINTS = [100, 80, 65, 50, 40, 30, 20, 10]
export const MASK = 30 // 刮刮層解析度（每邊格數）
export const BRUSH = 0.085 // 刮刀半徑（卡片寬 = 1）
export const TAP_MOVE = 0.06
export const MIN_REVEAL = 0.25

export interface Pt {
  x: number
  y: number
}

export const THEMES: { target: string; name: string; decoys: string[] }[] = [
  { target: '🍀', name: '幸運草', decoys: ['☘️', '🌿', '🌱', '🍃', '🌵'] },
  { target: '💎', name: '鑽石', decoys: ['🔷', '🔹', '💠', '🧊', '🔵'] },
  { target: '🌟', name: '閃亮星', decoys: ['⭐', '✨', '💫', '🌙', '☀️'] },
  { target: '🍓', name: '草莓', decoys: ['🍒', '🍎', '🍅', '🌶️', '🍉'] },
  { target: '🐱', name: '貓咪', decoys: ['🐶', '🐭', '🐹', '🐰', '🦊'] },
  { target: '🎁', name: '禮物', decoys: ['📦', '🎀', '🧧', '🛍️', '🎈'] },
  { target: '🍩', name: '甜甜圈', decoys: ['🥯', '🍪', '🧁', '🥨', '🍰'] },
]

export interface Card {
  cells: string[] // 9 格圖案
  target: number // 0..8
  mask: Uint8Array // 1 = 還蓋著
}

export interface Scratcher {
  card: Card
  last: Pt | null // 這一筆上一個點（刮線段用）
  pending: Pt | null // 這一筆的起點（可能是一次「點一下」）
  pendingReveal: number // 按下之前那一格已刮開的比例
  lockUntil: number // 遊戲時間（秒）
  foundRank: number | null // 本題第幾個找到
  foundAt: number | null // 找到的時間（玩家按下的時刻），名次依此排序
  total: number
  found: number
}

export type Phase = 'playing' | 'reveal' | 'over'
export type TapResult = { result: 'none' } | { result: 'correct'; rank: number; points: number } | { result: 'wrong'; cell: number }

const randInt = (rnd: () => number, n: number) => Math.min(n - 1, Math.floor(rnd() * n))

export function makeCard(theme: (typeof THEMES)[number], rnd: () => number): Card {
  const target = randInt(rnd, 9)
  const cells = Array.from({ length: 9 }, (_, i) => (i === target ? theme.target : theme.decoys[randInt(rnd, theme.decoys.length)]))
  return { cells, target, mask: new Uint8Array(MASK * MASK).fill(1) }
}

export const cellAt = (p: Pt) => Math.min(2, Math.floor(p.y * 3)) * 3 + Math.min(2, Math.floor(p.x * 3))

/** 在刮刮層刮掉以 p 為圓心、半徑 BRUSH 的圓 */
export function scratchDot(mask: Uint8Array, p: Pt) {
  const r = BRUSH * MASK
  const cx = p.x * MASK
  const cy = p.y * MASK
  const x0 = Math.max(0, Math.floor(cx - r))
  const x1 = Math.min(MASK - 1, Math.ceil(cx + r))
  const y0 = Math.max(0, Math.floor(cy - r))
  const y1 = Math.min(MASK - 1, Math.ceil(cy + r))
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) mask[y * MASK + x] = 0
    }
}

/** 沿線段刮（點很稀也不會漏，25Hz 的連續輸入照樣刮成一條線） */
export function scratchLine(mask: Uint8Array, a: Pt, b: Pt) {
  const d = Math.hypot(b.x - a.x, b.y - a.y)
  const steps = Math.max(1, Math.ceil(d / (BRUSH * 0.5)))
  for (let i = 0; i <= steps; i++) scratchDot(mask, { x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps })
}

/** 某一格刮開的比例 0..1 */
export function revealed(mask: Uint8Array, cell: number) {
  const r = Math.floor(cell / 3)
  const c = cell % 3
  let open = 0
  let n = 0
  for (let y = 0; y < MASK; y++) {
    if (Math.min(2, Math.floor((y * 3) / MASK)) !== r) continue
    for (let x = 0; x < MASK; x++) {
      if (Math.min(2, Math.floor((x * 3) / MASK)) !== c) continue
      n++
      if (!mask[y * MASK + x]) open++
    }
  }
  return n ? open / n : 0
}

export class ScratchLogic {
  players = new Map<string, Scratcher>()
  themes: (typeof THEMES)[number][]
  round = 0
  phase: Phase = 'playing'
  phaseStart = 0
  foundCount = 0
  /** 斷線的人不擋「全員找到」 */
  absent = new Set<string>()

  constructor(
    ids: string[],
    private rnd: () => number,
    readonly duration: number,
    readonly rounds: number = ROUNDS,
  ) {
    const pool = [...THEMES]
    this.themes = Array.from({ length: this.rounds }, () => pool.splice(randInt(rnd, pool.length), 1)[0])
    ids.forEach((id) =>
      this.players.set(id, {
        card: makeCard(this.themes[0], rnd),
        last: null,
        pending: null,
        pendingReveal: 0,
        lockUntil: -Infinity,
        foundRank: null,
        foundAt: null,
        total: 0,
        found: 0,
      }),
    )
  }

  get theme() {
    return this.themes[Math.min(this.round, this.rounds - 1)]
  }

  private active(s: Scratcher, now: number) {
    return this.phase === 'playing' && now < this.duration && s.foundRank === null && now >= s.lockUntil
  }

  isLocked(id: string, now: number) {
    const s = this.players.get(id)
    return !!s && now < s.lockUntil
  }

  /** 手指按下：開始新的一筆，可能是刮也可能是點 */
  tap(id: string, p: Pt, now: number) {
    const s = this.players.get(id)
    if (!s || !this.active(s, now)) return false
    s.pending = { ...p }
    s.pendingReveal = revealed(s.card.mask, cellAt(p))
    s.last = { ...p }
    scratchDot(s.card.mask, p)
    return true
  }

  /** drag：down=1 刮；down=0 結束這一筆，若是「點一下」就確認該格 */
  drag(id: string, p: Pt, down: boolean, now: number): TapResult {
    const s = this.players.get(id)
    if (!s) return { result: 'none' }
    if (!this.active(s, now)) {
      s.last = null
      s.pending = null
      return { result: 'none' }
    }
    if (down) {
      if (s.last) scratchLine(s.card.mask, s.last, p)
      else scratchDot(s.card.mask, p)
      s.last = { ...p }
      if (s.pending && Math.hypot(p.x - s.pending.x, p.y - s.pending.y) > TAP_MOVE) s.pending = null
      return { result: 'none' }
    }
    const start = s.pending
    s.last = null
    s.pending = null
    if (!start || Math.hypot(p.x - start.x, p.y - start.y) > TAP_MOVE) return { result: 'none' }
    return this.confirm(id, start, now)
  }

  private confirm(id: string, p: Pt, now: number): TapResult {
    const s = this.players.get(id)!
    const cell = cellAt(p)
    if (s.pendingReveal < MIN_REVEAL) return { result: 'none' } // 還沒刮開，當作在刮
    if (cell === s.card.target) {
      this.foundCount += 1
      // Rank by when the player actually tapped (phone clock), not by message arrival: anyone already ranked
      // who tapped later moves down one place and their points are adjusted.
      const pts = (r: number) => POINTS[Math.min(r, POINTS.length) - 1]
      let rank = 1
      for (const [oid, o] of this.players) {
        if (oid === id || o.foundRank === null || o.foundAt === null) continue
        if (o.foundAt <= now) rank += 1
        else { o.total += pts(o.foundRank + 1) - pts(o.foundRank); o.foundRank += 1 }
      }
      const points = pts(rank)
      s.foundRank = rank
      s.foundAt = now
      s.total += points
      s.found += 1
      return { result: 'correct', rank, points }
    }
    s.lockUntil = now + WRONG_LOCK
    return { result: 'wrong', cell }
  }

  /** 斷線：放開手指、不再擋全員找到 */
  release(id: string) {
    const s = this.players.get(id)
    if (s) {
      s.last = null
      s.pending = null
    }
    this.absent.add(id)
  }

  rejoin(id: string) {
    this.absent.delete(id)
  }

  hasFound(id: string) {
    return this.players.get(id)?.foundRank != null
  }

  advance(now: number): 'none' | 'reveal' | 'next' | 'over' {
    if (this.phase === 'over') return 'none'
    if (now >= this.duration) {
      this.phase = 'over'
      return 'over'
    }
    if (this.phase === 'playing') {
      const everyone = [...this.players].every(([id, s]) => s.foundRank !== null || this.absent.has(id))
      if (everyone || now - this.phaseStart >= ROUND_TIME - 1e-9) {
        this.phase = 'reveal'
        this.phaseStart = now
        return 'reveal'
      }
      return 'none'
    }
    if (now - this.phaseStart >= REVEAL_TIME - 1e-9) {
      this.round += 1
      if (this.round >= this.rounds) {
        this.phase = 'over'
        return 'over'
      }
      this.phase = 'playing'
      this.phaseStart = now
      this.foundCount = 0
      this.players.forEach((s) => {
        s.card = makeCard(this.theme, this.rnd)
        s.last = null
        s.pending = null
        s.lockUntil = -Infinity
        s.foundRank = null
        s.foundAt = null
      })
      return 'next'
    }
    return 'none'
  }

  isOver() {
    return this.phase === 'over'
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.players.forEach((s, id) => (out[id] = s.total))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.players.forEach((s, id) => (out[id] = `${s.total} 分（找到 ${s.found} 張）`))
    return out
  }
}
