import { playableTimes } from '@/sdk/beat-evidence'

/**
 * 035 熱狗接接樂：純規則，不碰畫面。
 * - 譜面：BPM 95、單軌；每小節從節奏型裡挑一種，偶爾出現切分音（落在半拍上）
 * - 時間一律以「開始那一刻（ctx.now()）起算的毫秒」表示，輸入用 ctx.inputTime 換算
 * - 判定：|誤差| ≤60ms 完美、≤120ms 很棒、≤200ms 還行；超過 200ms 都沒按到 = 失誤
 * - 同一個音符只判一次；附近沒有音符的亂按 = 扣分＋斷連擊（防止狂按）
 * - 完美／很棒：配料疊上熱狗；還行：掉一半（只疊半塊）；失誤：掉到地上
 * - 原始分數 = 每次判定分（含連擊加成）加總
 */
export const BPM = 95
export const BEAT_MS = 60000 / BPM
export const LEAD_BEATS = 4 // 第一個音符前的空拍（讓玩家看到第一個配料掉下來）
export const WINDOW = { perfect: 60, great: 120, good: 200 } as const
export const POINTS = { perfect: 300, great: 200, good: 100, miss: 0 } as const
export const STRAY_PENALTY = 50
/** 音符過了判定窗之後再等這麼久才算失誤（等網路晚到的輸入） */
export const MISS_GRACE_MS = 500
export const MAX_COMBO_BONUS = 40 // 連擊加成上限：40 連擊以上 ×2

export type Judge = 'perfect' | 'great' | 'good' | 'miss'

export const TOPPINGS = ['sausage', 'ketchup', 'onion', 'pickle', 'cheese', 'chili', 'lettuce', 'mustard'] as const
export type Topping = (typeof TOPPINGS)[number]

export interface Note {
  id: number
  t: number // ms，自開始起算
  kind: Topping
  pitch: number // 旋律音階索引
  sync: boolean // 是否是切分音（落在半拍）
}

/** 每小節的節奏型（拍內位置）；含 .5 的是切分／雙連快接 */
const SIMPLE: number[][] = [
  [0, 1, 2, 3],
  [0, 2],
  [0, 1, 2],
  [0, 2, 3],
  [0, 1, 3],
]
const SYNCOPATED: number[][] = [
  [0, 1.5, 2, 3],
  [0, 1, 2.5, 3],
  [0, 1.5, 3],
  [0, 2, 3.5],
  [0.5, 1.5, 2, 3],
  [0, 0.5, 1, 2.5, 3],
  [0, 1, 1.5, 2, 3.5],
  [0, 0.5, 1, 2, 2.5, 3],
]

/** 產生譜面：同一個 random 會得到同一份譜（全場共用一首曲子，支援曲目專屬多變節奏型） */
export function generateChart(
  random: () => number,
  durationSec: number,
  atBeat = (beat: number) => beat * BEAT_MS,
  customPatterns?: readonly (readonly number[])[],
  recordedBeats?: readonly number[],
): Note[] {
  const endMs = durationSec * 1000 - (customPatterns || recordedBeats ? 750 : 2000)
  const notes: Note[] = []
  let bar = 0
  let pitch = 4
  let kindIdx = Math.floor(random() * TOPPINGS.length)
  const add = (t: number, sync: boolean) => {
    pitch = Math.max(0, Math.min(7, pitch + Math.floor(random() * 5) - 2))
    if (random() < 0.6) kindIdx = (kindIdx + 1 + Math.floor(random() * (TOPPINGS.length - 1))) % TOPPINGS.length
    notes.push({ id: notes.length, t, kind: TOPPINGS[kindIdx], pitch, sync })
  }
  if (recordedBeats) {
    const from = Math.round(recordedBeats[LEAD_BEATS] * 1000)
    for (const { t, index } of playableTimes(recordedBeats, from, endMs)) add(t, !Number.isInteger(index))
    return notes
  }
  for (let beat = LEAD_BEATS; ; beat += 4, bar++) {
    let pattern: readonly number[]
    if (bar === 0) {
      // 第 1 小節暖身對拍（帶一拍留白呼吸）
      pattern = [0, 1, 2]
    } else if (customPatterns && customPatterns.length > 0) {
      // 依曲目專屬多變節奏型交替＋偶爾隨機穿插，確保每小節都有鮮明節奏起伏！
      const pick = random() < 0.72
        ? customPatterns[(bar - 1) % customPatterns.length]
        : customPatterns[Math.floor(random() * customPatterns.length)]
      pattern = pick
    } else {
      // 預設模式也大幅提高切分／雙連／留白變化比例（70% 多變切分）
      const useSync = bar >= 1 && random() < 0.7
      const pool = useSync ? SYNCOPATED : SIMPLE
      pattern = pool[Math.floor(random() * pool.length)]
    }
    let added = false
    // 五首原創曲在每個整拍和半拍均有敲擊。保留切分，同時補齊每小節兩個重音。
    for (const off of [...new Set([0, 2, ...pattern])].sort((a, b) => a - b)) {
      const t = Math.round(atBeat(beat + off))
      if (t > endMs) break
      add(t, !Number.isInteger(off))
      added = true
    }
    if (!added) break
  }
  return notes
}

export function judgeOffset(diffMs: number): Judge {
  const d = Math.abs(diffMs)
  if (d <= WINDOW.perfect) return 'perfect'
  if (d <= WINDOW.great) return 'great'
  if (d <= WINDOW.good) return 'good'
  return 'miss'
}

/** 連擊加成：hit 之前已有 combo 連擊，每連擊 +2.5%，最多 ×2 */
export function gainFor(judge: Judge, comboBefore: number) {
  return Math.round(POINTS[judge] * (1 + Math.min(comboBefore, MAX_COMBO_BONUS) * 0.025))
}

export interface StackItem {
  kind: Topping
  half: boolean
}

export interface PlayerState {
  score: number
  combo: number
  maxCombo: number
  judged: (Judge | null)[]
  counts: Record<Judge, number>
  stack: StackItem[]
  ground: Topping[]
}

export type HitEvent =
  | { type: 'judge'; playerId: string; note: Note; judge: Judge; gain: number; diff: number }
  | { type: 'stray'; playerId: string }

export class HotdogLogic {
  players = new Map<string, PlayerState>()

  constructor(
    ids: string[],
    readonly notes: Note[],
    readonly wrongPenalty = STRAY_PENALTY,
  ) {
    ids.forEach((id) =>
      this.players.set(id, {
        score: 0,
        combo: 0,
        maxCombo: 0,
        judged: notes.map(() => null),
        counts: { perfect: 0, great: 0, good: 0, miss: 0 },
        stack: [],
        ground: [],
      }),
    )
  }

  /** 玩家在 songMs（自開始起算）按下。回傳判定事件；不認識的玩家回 null */
  hit(id: string, songMs: number): HitEvent | null {
    const p = this.players.get(id)
    if (!p) return null
    let best = -1
    let bestDiff = Infinity
    for (let i = 0; i < this.notes.length; i++) {
      if (p.judged[i]) continue
      const diff = songMs - this.notes[i].t
      if (diff < -WINDOW.good) break // 之後的音符都更晚
      if (Math.abs(diff) <= WINDOW.good && Math.abs(diff) < Math.abs(bestDiff)) {
        best = i
        bestDiff = diff
      }
    }
    if (best < 0) {
      p.combo = 0
      p.score = Math.max(0, p.score - this.wrongPenalty)
      return { type: 'stray', playerId: id }
    }
    const judge = judgeOffset(bestDiff)
    const note = this.notes[best]
    const gain = gainFor(judge, p.combo)
    p.judged[best] = judge
    p.counts[judge]++
    p.combo++
    p.maxCombo = Math.max(p.maxCombo, p.combo)
    p.score += gain
    p.stack.push({ kind: note.kind, half: judge === 'good' })
    return { type: 'judge', playerId: id, note, judge, gain, diff: bestDiff }
  }

  /** 把已經來不及按的音符判成失誤（songMs 為現在時間） */
  sweep(songMs: number): HitEvent[] {
    const out: HitEvent[] = []
    for (let i = 0; i < this.notes.length; i++) {
      const note = this.notes[i]
      if (songMs - note.t <= WINDOW.good + MISS_GRACE_MS) break
      this.players.forEach((p, id) => {
        if (p.judged[i]) return
        p.judged[i] = 'miss'
        p.counts.miss++
        p.combo = 0
        p.ground.push(note.kind)
        out.push({ type: 'judge', playerId: id, note, judge: 'miss', gain: 0, diff: Infinity })
      })
    }
    return out
  }

  isOver(gameSec: number, durationSec: number) {
    return gameSec >= durationSec
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.players.forEach((p, id) => (out[id] = p.score))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.players.forEach((p, id) => {
      const layers = p.stack.reduce((s, it) => s + (it.half ? 0.5 : 1), 0)
      out[id] = `${layers} 層 · 最大連擊 ${p.maxCombo} · ${p.score} 分`
    })
    return out
  }
}
