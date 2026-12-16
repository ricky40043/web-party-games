import { playableTimes } from '@/sdk/beat-evidence'

/**
 * 018 節拍鼓手：純規則，不碰畫面。
 * - 譜面：BPM 100，以拍數定義（原創鼓譜，每小節從節奏型裡用亂數挑選並加花）
 * - 時間單位一律是「曲目時間」毫秒：0 = start() 當下的伺服器時鐘
 * - 判定：|誤差| ≤60 Perfect 300、≤120 Great 200、≤200 Good 100，其餘 Miss
 * - 同一音符只判定一次；空拍（附近沒有該軌音符）不扣分但中斷連擊
 * - 連擊 ≥10 之後，每個音符分數 +10%
 */
export const BPM = 100
export const BEAT_MS = 60000 / BPM
export const LEAD_MS = 2000 // 第一個音符前的預備時間
export const MEASURES = 14 // 14 小節 × 4 拍 = 56 拍 ≈ 33.6 秒
export const LANES = 2 // 0 大鼓、1 小鼓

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
  lane: number
}

export type Wave = 'sine' | 'square' | 'triangle' | 'sawtooth'
export interface Tone {
  t: number
  freq: number
  dur: number // 秒
  type: Wave
  vol: number
}

/** 拍子位置（第幾拍，可為 0.5）→ 曲目時間 */
export const beatToMs = (beat: number) => LEAD_MS + beat * BEAT_MS

/** 一小節的鼓型：[拍子位置, 軌道] */
type Pattern = [number, number][]
const GROOVES: Pattern[] = [
  [[0, 0], [1, 1], [2, 0], [3, 1]], // 基本 咚噠咚噠
  [[0, 0], [1, 1], [2, 0], [2.5, 0], [3, 1]],
  [[0, 0], [0.5, 0], [1, 1], [2, 0], [3, 1]],
  [[0, 0], [1, 1], [1.5, 0], [2, 0], [3, 1]],
  [[0, 0], [1, 1], [2.5, 0], [3, 1], [3.5, 1]],
]
const FILLS: Pattern[] = [
  [[0, 0], [1, 1], [2, 1], [2.5, 1], [3, 1], [3.5, 1]],
  [[0, 0], [1, 1], [2, 0], [2.5, 1], [3, 0], [3.5, 1]],
  [[0, 1], [0.5, 1], [1, 1], [2, 0], [2.5, 0], [3, 1]],
]

export function judgeOffset(offsetMs: number, window: HitWindow = WINDOW): Judgment {
  const d = Math.abs(offsetMs)
  if (d <= window.perfect) return 'perfect'
  if (d <= window.great) return 'great'
  if (d <= window.good) return 'good'
  return 'miss'
}

/** 依連擊（判定前的連擊數）算分 */
export function pointsFor(j: Judgment, comboBefore: number, comboAt = COMBO_BONUS_AT) {
  const base = POINTS[j]
  return comboBefore >= comboAt ? Math.round(base * (1 + COMBO_BONUS)) : base
}

/** 產生鼓譜：前兩小節固定暖身，第 4 的倍數小節與最後一小節是過門，其餘隨機鼓型 */
export function generateChart(random: () => number, measures = MEASURES, atBeat = beatToMs): Note[] {
  const notes: Note[] = []
  for (let m = 0; m < measures; m++) {
    let pat: Pattern
    if (m < 2) pat = GROOVES[0]
    else if (m === measures - 1) pat = [[0, 0], [1, 1], [2, 0], [2.5, 1], [3, 0]]
    else if (m % 4 === 3) pat = FILLS[Math.floor(random() * FILLS.length)]
    else pat = GROOVES[Math.floor(random() * GROOVES.length)]
    for (const [b, lane] of pat) notes.push({ id: 0, t: Math.round(atBeat(m * 4 + b)), lane })
  }
  notes.sort((a, b) => a.t - b.t || a.lane - b.lane)
  notes.forEach((n, i) => (n.id = i))
  return notes
}

export function chartForTrack(random: () => number, beats: readonly number[], duration: number): Note[] {
  const times = playableTimes(beats, LEAD_MS, duration * 1000 - 750)
  // 大鼓落在正拍，喀聲接反拍；同一拍內的加花交替兩軌。
  let prev = 1
  return times.map(({ t, index }, id) => {
    const lane = Number.isInteger(index) ? (index % 2 || (index % 4 === 2 && random() < 0.3 ? 1 : 0)) : 1 - prev
    prev = lane
    return { id, t, lane }
  })
}

const BASS = [131, 110, 87, 98] // C A F G
const SCALE = [523, 587, 659, 784, 880, 1047] // C 大調五聲音階

/** 伴奏：譜面上的鼓聲 + 八分音符腳踏鈸 + 低音 + 隨機旋律 */
export function generateMusic(chart: Note[], random: () => number, measures = MEASURES): Tone[] {
  const tones: Tone[] = []
  for (const n of chart) {
    if (n.lane === 0) tones.push({ t: n.t, freq: 65, dur: 0.18, type: 'sine', vol: 0.35 })
    else tones.push({ t: n.t, freq: 240, dur: 0.09, type: 'square', vol: 0.09 })
  }
  // 預備拍：四下滴答
  for (let b = -4; b < 0; b++) tones.push({ t: beatToMs(b), freq: 1200, dur: 0.05, type: 'sine', vol: 0.06 })
  for (let m = 0; m < measures; m++) {
    for (let e = 0; e < 8; e++) tones.push({ t: beatToMs(m * 4 + e / 2), freq: 6000, dur: 0.02, type: 'square', vol: 0.012 })
    const root = BASS[m % 4]
    tones.push({ t: beatToMs(m * 4), freq: root, dur: 0.5, type: 'triangle', vol: 0.12 })
    tones.push({ t: beatToMs(m * 4 + 2), freq: root, dur: 0.5, type: 'triangle', vol: 0.12 })
    if (m >= 2) {
      let idx = Math.floor(random() * SCALE.length)
      for (let b = 0; b < 4; b += 0.5) {
        if (random() < 0.45) continue
        idx = Math.max(0, Math.min(SCALE.length - 1, idx + Math.floor(random() * 3) - 1))
        tones.push({ t: beatToMs(m * 4 + b), freq: SCALE[idx], dur: 0.16, type: 'triangle', vol: 0.05 })
      }
    }
  }
  tones.forEach((t) => (t.t = Math.round(t.t)))
  return tones.sort((a, b) => a.t - b.t)
}

export interface PlayerStats {
  score: number
  combo: number
  maxCombo: number
  counts: Record<Judgment, number>
  judged: Map<number, Judgment>
  last: { judgment: Judgment | 'break'; at: number } | null
}

export type HitResult =
  | { kind: 'judged'; judgment: Judgment; points: number; noteId: number; lane: number }
  | { kind: 'empty' }
  | { kind: 'ignored' }

export class BeatDrummerLogic {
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
        last: null,
      }),
    )
  }

  get lastNoteMs() {
    return this.chart.length ? this.chart[this.chart.length - 1].t : 0
  }

  /** atMs：曲目時間（伺服器時鐘換算） */
  hit(id: string, lane: number, atMs: number): HitResult {
    const p = this.players.get(id)
    if (!p || !Number.isInteger(lane) || lane < 0 || lane >= LANES || !Number.isFinite(atMs)) return { kind: 'ignored' }
    let best: Note | null = null
    for (const n of this.chart) {
      if (n.t - atMs > this.window.good) break
      if (n.lane !== lane || p.judged.has(n.id)) continue
      if (Math.abs(n.t - atMs) > this.window.good) continue
      if (!best || Math.abs(n.t - atMs) < Math.abs(best.t - atMs)) best = n
    }
    if (!best) {
      p.combo = 0
      p.last = { judgment: 'break', at: atMs }
      return { kind: 'empty' }
    }
    const judgment = judgeOffset(atMs - best.t, this.window)
    const points = pointsFor(judgment, p.combo, this.comboAt)
    this.record(p, best.id, judgment, points, atMs)
    return { kind: 'judged', judgment, points, noteId: best.id, lane }
  }

  /** 已過判定範圍還沒被打的音符記為 Miss，回傳這次新增 Miss 的玩家 */
  sweep(songMs: number, arrivalGraceMs = 0): string[] {
    const missed = new Set<string>()
    for (const n of this.chart) {
      if (n.t + this.window.good + arrivalGraceMs >= songMs) break
      this.players.forEach((p, id) => {
        if (p.judged.has(n.id)) return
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

  /** 全部音符都判定完（或時間到）就結束 */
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
