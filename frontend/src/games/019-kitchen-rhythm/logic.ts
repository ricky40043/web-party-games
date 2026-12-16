import { playableTimes } from '@/sdk/beat-evidence'
import { shuffle } from '@/sdk/random'

/**
 * 019 節奏廚房：純規則，不碰畫面。
 * - 三條軌：0 切🔪、1 攪🥄、2 翻🍳
 * - 譜面：BPM 110，以拍數定義（原創廚房節奏，每小節從節奏型裡用亂數挑選、隨機換軌）
 * - 時間單位一律是「曲目時間」毫秒：0 = start() 當下的伺服器時鐘
 * - 判定：|誤差| ≤60 Perfect 300、≤120 Great 200、≤200 Good 100，其餘 Miss
 * - 同一音符只判定一次；空拍（附近沒有該軌音符）不扣分但中斷連擊
 * - 連擊 ≥10 之後，每個音符分數 +10%
 */
export const BPM = 110
export const BEAT_MS = 60000 / BPM
export const LEAD_MS = 2000 // 第一個音符前的預備時間
export const MEASURES = 15 // 15 小節 × 4 拍 = 60 拍 ≈ 32.7 秒
export const LANES = 3 // 0 切、1 攪、2 翻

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

/** 一小節的節奏型：[拍子位置, 軌道代號]；軌道代號 A/B/C 會在產生時隨機對應到三條軌 */
type Pattern = [number, number][]
const RHYTHMS: Pattern[] = [
  [[0, 0], [1, 0], [2, 1], [3, 2]], // 切 切 攪 翻
  [[0, 0], [0.5, 0], [1, 0], [2, 1], [3, 1]], // 切切切 攪 攪
  [[0, 1], [1, 1], [2, 0], [2.5, 0], [3, 2]],
  [[0, 0], [1, 2], [1.5, 0], [2, 1], [3, 2]],
  [[0, 2], [1, 0], [2, 1], [2.5, 1], [3, 0]],
]
const FINALE: Pattern = [[0, 0], [0.5, 0], [1, 0], [1.5, 0], [2, 1], [3, 2]]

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

/** 產生譜面：前兩小節固定暖身（不換軌），最後一小節收尾，其餘隨機節奏型並隨機換軌 */
export function generateChart(random: () => number, measures = MEASURES, atBeat = beatToMs): Note[] {
  const notes: Note[] = []
  for (let m = 0; m < measures; m++) {
    let pat: Pattern
    let map = [0, 1, 2]
    if (m < 2) pat = RHYTHMS[0]
    else if (m === measures - 1) pat = FINALE
    else {
      pat = RHYTHMS[Math.floor(random() * RHYTHMS.length)]
      // 隨機排列三條軌（Fisher–Yates）
      map = [0, 1, 2]
      for (let i = 2; i > 0; i--) {
        const j = Math.floor(random() * (i + 1))
        ;[map[i], map[j]] = [map[j], map[i]]
      }
    }
    for (const [b, lane] of pat) notes.push({ id: 0, t: Math.round(atBeat(m * 4 + b)), lane: map[lane] })
  }
  notes.sort((a, b) => a.t - b.t || a.lane - b.lane)
  notes.forEach((n, i) => (n.id = i))
  return notes
}

export function chartForTrack(random: () => number, beats: readonly number[], duration: number): Note[] {
  const times = playableTimes(beats, LEAD_MS, duration * 1000 - 750)
  // 每小節換一次切、炒、盛的順序，半拍連擊沿用前一個動作。
  let order = [0, 1, 2]
  let bar = -1
  return times.map(({ t, index }, id) => {
    const current = Math.floor(index / 4)
    if (current !== bar) {
      bar = current
      if (id >= 8) order = shuffle([0, 1, 2], random)
    }
    const step = Math.floor(index) % 4
    return { id, t, lane: order[Math.max(0, step - 1)] }
  })
}

const BASS = [147, 196, 165, 220] // D G E A
const SCALE = [587, 659, 740, 880, 988, 1175] // D 大調五聲音階
/** 三種廚房聲：切（短促高音）、攪（柔和滑音感）、翻（低沉一聲） */
const KITCHEN: Omit<Tone, 't'>[] = [
  { freq: 1800, dur: 0.04, type: 'square', vol: 0.07 },
  { freq: 520, dur: 0.14, type: 'triangle', vol: 0.12 },
  { freq: 150, dur: 0.16, type: 'sawtooth', vol: 0.09 },
]

/** 伴奏：譜面上的廚房聲 + 鼓 + 低音 + 隨機旋律 */
export function generateMusic(chart: Note[], random: () => number, measures = MEASURES): Tone[] {
  const tones: Tone[] = []
  for (const n of chart) tones.push({ t: n.t, ...KITCHEN[n.lane] })
  // 預備拍：四下滴答
  for (let b = -4; b < 0; b++) tones.push({ t: beatToMs(b), freq: 1200, dur: 0.05, type: 'sine', vol: 0.06 })
  for (let m = 0; m < measures; m++) {
    for (let b = 0; b < 4; b++) {
      if (b % 2 === 0) tones.push({ t: beatToMs(m * 4 + b), freq: 60, dur: 0.15, type: 'sine', vol: 0.25 })
      tones.push({ t: beatToMs(m * 4 + b + 0.5), freq: 5000, dur: 0.02, type: 'square', vol: 0.012 })
    }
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

export class KitchenRhythmLogic {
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
