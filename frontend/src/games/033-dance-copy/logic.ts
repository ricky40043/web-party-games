import { playableTimes } from '@/sdk/beat-evidence'

/**
 * 033 舞步模仿：純規則，不碰畫面。
 * - 四條軌：0 ↑、1 ↓、2 ←、3 →
 * - 譜面：BPM 120，以拍數定義（原創舞步，用亂數挑選節奏型與方向）；偶爾出現雙押（同時兩個方向）
 * - 時間單位一律是「曲目時間」毫秒：0 = start() 當下的伺服器時鐘
 * - 判定：|誤差| ≤60 Perfect 300、≤120 Great 200、≤200 Good 100，其餘 Miss
 *   雙押：兩個方向都在判定範圍內按到才算，以誤差較大的那一下決定等級；只按到一個 → Miss
 * - 同一音符只判定一次；空拍（附近沒有該方向的音符）不扣分但中斷連擊
 * - 連擊 ≥10 之後，每個音符分數 +10%
 */
export const BPM = 120
export const BEAT_MS = 60000 / BPM
export const LEAD_MS = 2000
export const MEASURES = 20 // 20 小節 × 4 拍 = 80 拍 = 40 秒
export const LANES = 4
export const ARROWS = ['↑', '↓', '←', '→']
export const CHORD_CHANCE = 0.14

export interface HitWindow {
  readonly perfect: number
  readonly great: number
  readonly good: number
}

export const WINDOW: HitWindow = { perfect: 60, great: 120, good: 200 } as const
export const POINTS = { perfect: 300, great: 200, good: 100, miss: 0 } as const
export const COMBO_BONUS_AT = 10
export const COMBO_BONUS = 0.1

export type Judgment = 'perfect' | 'great' | 'good' | 'miss'
export const JUDGMENT_LABEL: Record<Judgment, string> = { perfect: 'Perfect', great: 'Great', good: 'Good', miss: 'Miss' }

export interface Note {
  id: number
  t: number // 曲目時間 ms
  lanes: number[] // 一個方向；雙押時兩個
}

export type Wave = 'sine' | 'square' | 'triangle' | 'sawtooth'
export interface Tone {
  t: number
  freq: number
  dur: number
  type: Wave
  vol: number
}

export const beatToMs = (beat: number) => LEAD_MS + beat * BEAT_MS

/** 一小節的節奏型（拍子位置） */
const RHYTHMS: number[][] = [
  [0, 1, 2, 3],
  [0, 1, 2, 2.5, 3],
  [0, 0.5, 1, 2, 3],
  [0, 1, 1.5, 2, 3],
  [0, 2, 3],
  [0, 1, 2],
]

export function judgeOffset(offsetMs: number, window: HitWindow = WINDOW): Judgment {
  const d = Math.abs(offsetMs)
  if (d <= window.perfect) return 'perfect'
  if (d <= window.great) return 'great'
  if (d <= window.good) return 'good'
  return 'miss'
}

export function pointsFor(j: Judgment, comboBefore: number, comboAt = COMBO_BONUS_AT) {
  const base = POINTS[j]
  return comboBefore >= comboAt ? Math.round(base * (1 + COMBO_BONUS)) : base
}

/**
 * 產生舞譜：前兩小節固定暖身（↑↓←→），最後一小節以 ←→ 雙押收尾。
 * 每個音符的方向都不跟前一個音符重複，所以同方向兩音符至少間隔一拍（判定範圍不會重疊）。
 * 雙押只放在整拍上。
 */
export function generateChart(random: () => number, measures = MEASURES, atBeat = beatToMs): Note[] {
  const notes: Note[] = []
  let prev: number[] = []
  const pickLane = (exclude: number[]) => {
    const pool = [0, 1, 2, 3].filter((l) => !exclude.includes(l))
    return pool[Math.floor(random() * pool.length)]
  }
  for (let m = 0; m < measures; m++) {
    if (m < 2) {
      for (let b = 0; b < 4; b++) {
        prev = [b]
        notes.push({ id: 0, t: Math.round(atBeat(m * 4 + b)), lanes: [b] })
      }
      continue
    }
    if (m === measures - 1) {
      const a = pickLane(prev)
      const b = pickLane([a])
      notes.push({ id: 0, t: Math.round(atBeat(m * 4)), lanes: [a] })
      notes.push({ id: 0, t: Math.round(atBeat(m * 4 + 1)), lanes: [b] })
      notes.push({ id: 0, t: Math.round(atBeat(m * 4 + 2)), lanes: [2, 3] })
      continue
    }
    const rhythm = RHYTHMS[Math.floor(random() * RHYTHMS.length)]
    for (const b of rhythm) {
      const onBeat = b % 1 === 0
      let lanes: number[]
      if (onBeat && prev.length < 2 && random() < CHORD_CHANCE) {
        const a = pickLane(prev)
        const c = pickLane([...prev, a])
        lanes = [a, c].sort((x, y) => x - y)
      } else lanes = [pickLane(prev)]
      prev = lanes
      notes.push({ id: 0, t: Math.round(atBeat(m * 4 + b)), lanes })
    }
  }
  notes.forEach((n, i) => (n.id = i))
  return notes
}

export function chartForTrack(random: () => number, beats: readonly number[], duration: number): Note[] {
  const times = playableTimes(beats, LEAD_MS, duration * 1000 - 750)
  // 快速連步不疊雙押，預留雙腳切換時間。
  let previous: number[] = []
  return times.map(({ t, index }, id) => {
    const pool = [0, 1, 2, 3].filter(lane => !previous.includes(lane))
    const lanes = [id < 4 ? id : pool.splice(Math.floor(random() * pool.length), 1)[0]]
    if (id >= 4 && previous.length === 1 && index % 2 === 0 &&
        t - times[id - 1].t >= 350 && (id === times.length - 1 || times[id + 1].t - t >= 350) &&
        random() < CHORD_CHANCE) {
      lanes.push(pool[Math.floor(random() * pool.length)])
      lanes.sort()
    }
    previous = lanes
    return { id, t, lanes }
  })
}

const BASS = [110, 147, 131, 165] // A D C E
const SCALE = [440, 523, 587, 659, 784, 880] // A 小調五聲音階

/** 伴奏：四拍大鼓、反拍拍手、低音、舞步提示音與隨機旋律 */
export function generateMusic(chart: Note[], random: () => number, measures = MEASURES): Tone[] {
  const tones: Tone[] = []
  for (let b = -4; b < 0; b++) tones.push({ t: beatToMs(b), freq: 1200, dur: 0.05, type: 'sine', vol: 0.06 })
  for (let m = 0; m < measures; m++) {
    const root = BASS[m % 4]
    for (let b = 0; b < 4; b++) {
      tones.push({ t: beatToMs(m * 4 + b), freq: 60, dur: 0.16, type: 'sine', vol: 0.3 })
      if (b % 2 === 1) tones.push({ t: beatToMs(m * 4 + b), freq: 2200, dur: 0.05, type: 'square', vol: 0.03 })
      tones.push({ t: beatToMs(m * 4 + b + 0.5), freq: root, dur: 0.2, type: 'sawtooth', vol: 0.05 })
    }
    if (m >= 2) {
      let idx = Math.floor(random() * SCALE.length)
      for (let b = 0; b < 4; b += 0.5) {
        if (random() < 0.5) continue
        idx = Math.max(0, Math.min(SCALE.length - 1, idx + Math.floor(random() * 3) - 1))
        tones.push({ t: beatToMs(m * 4 + b), freq: SCALE[idx], dur: 0.14, type: 'triangle', vol: 0.05 })
      }
    }
  }
  // 舞步提示音：每個方向一個音高，雙押兩音一起
  const CUE = [988, 523, 659, 784]
  for (const n of chart) for (const l of n.lanes) tones.push({ t: n.t, freq: CUE[l], dur: 0.08, type: 'square', vol: 0.04 })
  tones.forEach((t) => (t.t = Math.round(t.t)))
  return tones.sort((a, b) => a.t - b.t)
}

export interface PlayerStats {
  score: number
  combo: number
  maxCombo: number
  counts: Record<Judgment, number>
  judged: Map<number, Judgment>
  /** 雙押按了一半：noteId → 已按的方向與最大誤差 */
  partial: Map<number, { lanes: Set<number>; worst: number }>
  last: { judgment: Judgment | 'break'; at: number } | null
}

export type HitResult =
  | { kind: 'judged'; judgment: Judgment; points: number; noteId: number; lanes: number[] }
  | { kind: 'partial'; noteId: number; lane: number }
  | { kind: 'empty' }
  | { kind: 'ignored' }

export class DanceCopyLogic {
  players = new Map<string, PlayerStats>()

  constructor(
    ids: string[],
    readonly chart: Note[],
    readonly comboAt = COMBO_BONUS_AT,
    readonly window: HitWindow = WINDOW,
  ) {
    ids.forEach((id) =>
      this.players.set(id, {
        score: 0,
        combo: 0,
        maxCombo: 0,
        counts: { perfect: 0, great: 0, good: 0, miss: 0 },
        judged: new Map(),
        partial: new Map(),
        last: null,
      }),
    )
  }

  get lastNoteMs() {
    return this.chart.length ? this.chart[this.chart.length - 1].t : 0
  }

  hit(id: string, lane: number, atMs: number): HitResult {
    const p = this.players.get(id)
    if (!p || !Number.isInteger(lane) || lane < 0 || lane >= LANES || !Number.isFinite(atMs)) return { kind: 'ignored' }
    let best: Note | null = null
    for (const n of this.chart) {
      if (n.t - atMs > this.window.good) break
      if (!n.lanes.includes(lane) || p.judged.has(n.id)) continue
      if (p.partial.get(n.id)?.lanes.has(lane)) continue
      if (Math.abs(n.t - atMs) > this.window.good) continue
      if (!best || Math.abs(n.t - atMs) < Math.abs(best.t - atMs)) best = n
    }
    if (!best) {
      p.combo = 0
      p.last = { judgment: 'break', at: atMs }
      return { kind: 'empty' }
    }
    const off = Math.abs(atMs - best.t)
    let worst = off
    if (best.lanes.length > 1) {
      const part = p.partial.get(best.id) ?? { lanes: new Set<number>(), worst: 0 }
      part.lanes.add(lane)
      part.worst = Math.max(part.worst, off)
      if (part.lanes.size < best.lanes.length) {
        p.partial.set(best.id, part)
        return { kind: 'partial', noteId: best.id, lane }
      }
      p.partial.delete(best.id)
      worst = part.worst
    }
    const judgment = judgeOffset(worst, this.window)
    const points = pointsFor(judgment, p.combo, this.comboAt)
    this.record(p, best.id, judgment, points, atMs)
    return { kind: 'judged', judgment, points, noteId: best.id, lanes: best.lanes }
  }

  /** 診斷空拍原因，讓手機控制器能明確提示「按錯方向 / 太早了 / 太晚了 / 空拍」 */
  diagnoseEmpty(id: string, lane: number, atMs: number): 'wrong-lane' | 'early' | 'late' | 'empty' {
    const p = this.players.get(id)
    if (!p) return 'empty'
    // 1. 先檢查當下判定視窗內是否有「別的方向」的未判定音符
    for (const n of this.chart) {
      if (n.t - atMs > this.window.good) break
      if (p.judged.has(n.id)) continue
      if (Math.abs(n.t - atMs) <= this.window.good && !n.lanes.includes(lane)) {
        return 'wrong-lane'
      }
    }
    // 2. 再檢查同軌道附近（good ~ good + 320ms）是否有音符，判斷太早或太晚
    let nearestDiff: number | null = null
    const maxHint = this.window.good + 320
    for (const n of this.chart) {
      if (n.t - atMs > maxHint) break
      if (!n.lanes.includes(lane) || p.judged.has(n.id)) continue
      const diff = atMs - n.t // 負 = 太早，正 = 太晚
      if (Math.abs(diff) <= maxHint && (nearestDiff === null || Math.abs(diff) < Math.abs(nearestDiff))) {
        nearestDiff = diff
      }
    }
    if (nearestDiff !== null) return nearestDiff < 0 ? 'early' : 'late'
    return 'empty'
  }

  /** 過了判定範圍還沒完成的音符（含只按一半的雙押）記為 Miss */
  sweep(songMs: number, arrivalGraceMs = 0): string[] {
    const missed = new Set<string>()
    for (const n of this.chart) {
      if (n.t + this.window.good + arrivalGraceMs >= songMs) break
      this.players.forEach((p, id) => {
        if (p.judged.has(n.id)) return
        p.partial.delete(n.id)
        this.record(p, n.id, 'miss', 0, n.t + this.window.good)
        missed.add(id)
      })
    }
    return [...missed]
  }

  private record(p: PlayerStats, noteId: number, j: Judgment, points: number, at: number) {
    p.judged.set(noteId, j)
    p.counts[j] += 1
    p.score += points
    if (j === 'miss') p.combo = 0
    else {
      p.combo += 1
      p.maxCombo = Math.max(p.maxCombo, p.combo)
    }
    p.last = { judgment: j, at }
  }

  isOver(songMs: number, gameTime: number, duration: number) {
    return gameTime >= duration || songMs > this.lastNoteMs + WINDOW.good + 1500
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.players.forEach((p, id) => (out[id] = p.score))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.players.forEach((p, id) => {
      out[id] = `${p.score} 分・Perfect ${p.counts.perfect}・最大連擊 ${p.maxCombo}`
    })
    return out
  }
}
