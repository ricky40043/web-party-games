/**
 * 020 跟我拍拍：純規則，不碰畫面。
 * - 每輪主畫面先示範一段 2 軌節奏（軌 0 = 高音、軌 1 = 低音），玩家再照著拍
 * - 以玩家第一下為起點對齊示範的第一個音
 * - 每個音找時間最接近的一下：同軌且誤差 ≤120ms 完美 3 分、≤220ms 2 分、≤350ms 1 分；錯軌 0 分
 * - 沒有對到任何音的多拍每下扣 1 分（單輪最低 0 分）
 * - 共 4 輪，音數 4 → 7；總分 = 各輪加總
 */
export const ROUNDS = 4
export const NOTE_COUNTS = [4, 5, 6, 7]
export const WINDOW_MS = 350
export const GRADES = [
  { within: 120, points: 3 },
  { within: 220, points: 2 },
  { within: 350, points: 1 },
]
/** 兩個音的間隔（毫秒） */
export const CLAP_BEAT_MS = 500
/** 每輪每人最多記錄幾下（避免亂按灌爆訊息） */
export const MAX_TAPS = 24

export interface Note {
  lane: number // 0 高音、1 低音
  t: number // 相對於第一個音的毫秒
}

export interface Tap {
  lane: number
  t: number // 伺服器時鐘毫秒
}

export interface Judgement {
  points: number
  perfect: number
  good: number
  ok: number
  miss: number // 沒拍到或錯軌
  extra: number // 多拍
  /** 每個音得到的分數（0～3） */
  perNote: number[]
}

/** 產生 n 個音的節奏；兩軌都至少出現一次 */
export function makePattern(n: number, rnd: () => number): Note[] {
  const notes: Note[] = []
  // 與開局校正同為 120 BPM；插入半拍時一定演示完整的「主、半、主」。
  for (let t = 0; notes.length < n; t += CLAP_BEAT_MS) {
    notes.push({ lane: rnd() < 0.5 ? 0 : 1, t })
    if (notes.length + 2 <= n && rnd() < .45) {
      notes.push({ lane: rnd() < 0.5 ? 0 : 1, t: t + CLAP_BEAT_MS / 2 })
    }
  }
  if (n >= 2 && notes.every((x) => x.lane === notes[0].lane)) {
    const k = 1 + Math.floor(rnd() * (n - 1))
    notes[k].lane = 1 - notes[0].lane
  }
  return notes
}

export function patternLength(p: Note[]) {
  return p.length ? p[p.length - 1].t : 0
}

export function gradeFor(diffMs: number): number {
  const d = Math.abs(diffMs)
  for (const g of GRADES) if (d <= g.within) return g.points
  return 0
}

/** 比對一輪的拍子 */
export function judge(pattern: Note[], taps: Tap[]): Judgement {
  const out: Judgement = { points: 0, perfect: 0, good: 0, ok: 0, miss: 0, extra: 0, perNote: [] }
  const sorted = taps.slice().sort((a, b) => a.t - b.t)
  if (!sorted.length) {
    out.miss = pattern.length
    out.perNote = pattern.map(() => 0)
    return out
  }
  const origin = sorted[0].t
  const rel = sorted.map((x) => ({ lane: x.lane, t: x.t - origin, used: false }))
  let sum = 0
  for (const note of pattern) {
    let best = -1
    let bestSame = -1
    for (let i = 0; i < rel.length; i++) {
      const r = rel[i]
      if (r.used) continue
      const d = Math.abs(r.t - note.t)
      if (d > WINDOW_MS) continue
      if (best < 0 || d < Math.abs(rel[best].t - note.t)) best = i
      if (r.lane === note.lane && (bestSame < 0 || d < Math.abs(rel[bestSame].t - note.t))) bestSame = i
    }
    const pickIdx = bestSame >= 0 ? bestSame : best
    if (pickIdx < 0) {
      out.miss += 1
      out.perNote.push(0)
      continue
    }
    rel[pickIdx].used = true
    if (bestSame < 0) {
      // 時間對但拍錯軌：不給分
      out.miss += 1
      out.perNote.push(0)
      continue
    }
    const pts = gradeFor(rel[pickIdx].t - note.t)
    out.perNote.push(pts)
    sum += pts
    if (pts === 3) out.perfect += 1
    else if (pts === 2) out.good += 1
    else out.ok += 1
  }
  out.extra = rel.filter((r) => !r.used).length
  out.points = Math.max(0, sum - out.extra)
  return out
}

export class CopyClapLogic {
  totals = new Map<string, number>()
  perfects = new Map<string, number>()
  taps = new Map<string, Tap[]>()
  lastRound = new Map<string, Judgement>()
  pattern: Note[] = []
  round = -1
  open = false
  finished = false

  constructor(readonly ids: string[], readonly rounds: number = ROUNDS) {
    ids.forEach((id) => {
      this.totals.set(id, 0)
      this.perfects.set(id, 0)
      this.taps.set(id, [])
    })
  }

  startRound(pattern: Note[]) {
    this.round += 1
    this.pattern = pattern
    this.ids.forEach((id) => this.taps.set(id, []))
    this.lastRound.clear()
    this.open = false
  }

  /** 開放玩家拍 */
  openInput() {
    this.open = true
  }

  /** 回傳是否記錄 */
  tap(id: string, lane: number, atMs: number): boolean {
    const list = this.taps.get(id)
    if (!list || !this.open || this.finished) return false
    if (lane !== 0 && lane !== 1) return false
    if (list.length >= MAX_TAPS) return false
    list.push({ lane, t: atMs })
    return true
  }

  /** 結束本輪並計分 */
  closeRound(): Map<string, Judgement> {
    this.open = false
    this.ids.forEach((id) => {
      const j = judge(this.pattern, this.taps.get(id) ?? [])
      this.lastRound.set(id, j)
      this.totals.set(id, (this.totals.get(id) ?? 0) + j.points)
      this.perfects.set(id, (this.perfects.get(id) ?? 0) + j.perfect)
    })
    if (this.round >= this.rounds - 1) this.finished = true
    return this.lastRound
  }

  /** 每人每輪都已拍滿音數時可以提早收卷 */
  everyoneDone(): boolean {
    return this.ids.every((id) => (this.taps.get(id)?.length ?? 0) >= this.pattern.length)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.totals.forEach((v, id) => (out[id] = v))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.totals.forEach((v, id) => (out[id] = `${v} 分（完美 ${this.perfects.get(id) ?? 0} 下）`))
    return out
  }
}
