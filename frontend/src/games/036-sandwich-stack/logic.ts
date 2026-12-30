import { playableTimes } from '@/sdk/beat-evidence'

/**
 * 036 三明治疊疊：純規則，不碰畫面。
 * - 譜面：BPM 105、兩軌。每份三明治 = 4 個食材（lane 0 放料）＋ 1 片吐司（lane 1 蓋上），之後休息 2 拍
 * - 時間一律以「開始那一刻（ctx.now()）起算的毫秒」表示，輸入用 ctx.inputTime 換算
 * - 判定：|誤差| ≤60ms 完美、≤120ms 很棒、≤200ms 還行；超過 200ms 都沒按到 = 失誤
 * - 同一個音符只判一次；附近沒有音符的亂按 = 扣分＋斷連擊
 * - 蓋錯時機（右鍵亂按或吐司失誤）：這一份三明治整份散掉
 * - 吐司蓋上、沒散掉、而且至少放上 1 個食材 = 完成一份 +500
 * - 原始分數 = 判定分（含連擊加成）加總 + 每份完成的三明治 500
 */
export const BPM = 105
export const BEAT_MS = 60000 / BPM
export const LEAD_BEATS = 4
export const WINDOW = { perfect: 60, great: 120, good: 200 } as const
export const POINTS = { perfect: 300, great: 200, good: 100, miss: 0 } as const
export const SANDWICH_BONUS = 500
export const STRAY_PENALTY = 50
/** 音符過了判定窗之後再等這麼久才算失誤（等網路晚到的輸入） */
export const MISS_GRACE_MS = 500
export const MAX_COMBO_BONUS = 40
export const ITEMS_PER_SANDWICH = 4
export const GROUP_BEATS = 6 // 4 拍放料 + 吐司 + 休息

export type Judge = 'perfect' | 'great' | 'good' | 'miss'
export const INGREDIENTS = ['lettuce', 'tomato', 'cheese', 'ham', 'egg', 'cucumber', 'bacon', 'onion'] as const
export type Ingredient = (typeof INGREDIENTS)[number]
export type Kind = Ingredient | 'bread'

export interface Note {
  id: number
  t: number
  lane: 0 | 1
  kind: Kind
  group: number
  pitch: number
}

/** 4 個食材在一組裡的拍內位置（含 .5 的是半拍） */
const PATTERNS: number[][] = [
  [0, 1, 2, 3],
  [0, 1, 2, 3],
  [0, 0.5, 1, 2],
  [0, 1, 2, 2.5],
  [0, 1.5, 2, 3],
  [0, 1, 1.5, 3],
]

export function chartForTrack(random: () => number, beats: readonly number[], duration: number): Note[] {
  if (beats.length <= LEAD_BEATS) return []
  const from = Math.round(beats[LEAD_BEATS] * 1000)
  const times = playableTimes(beats, from, duration * 1000 - 750)
  const size = ITEMS_PER_SANDWICH + 1
  // 每份必須四料一蓋。僅從尾段減少多餘的半拍，再考慮弱拍，保留全部重拍。
  let extra = times.length % size
  for (const halves of [true, false]) {
    for (let i = times.length - 1; extra && i >= 0; i--) {
      const index = times[i].index
      if (halves ? !Number.isInteger(index) : index % 2 === 1) {
        times.splice(i, 1)
        extra--
      }
    }
  }
  if (extra > 0) times.splice(times.length - extra, extra)
  return times.map(({ t }, id) => {
    const group = Math.floor(id / size)
    const step = id % size
    if (step === ITEMS_PER_SANDWICH) return { id, t, group, lane: 1, kind: 'bread', pitch: 0 }
    const kind = INGREDIENTS[Math.floor(random() * INGREDIENTS.length)]
    return { id, t, group, lane: 0, kind, pitch: step * 2 }
  })
}

export function generateChart(random: () => number, durationSec: number, atBeat = (beat:number)=>beat*BEAT_MS): Note[] {
  const endMs = durationSec * 1000 - 2000
  const notes: Note[] = []
  for (let group = 0; ; group++) {
    const base = LEAD_BEATS + group * GROUP_BEATS
    // 吐司在第 4 拍，偶爾晚半拍
    const breadBeat = base + 4 + (group >= 2 && random() < 0.25 ? 0.5 : 0)
    if (Math.round(atBeat(breadBeat)) > endMs) break
    // 前兩份暖身用整拍
    const pattern = group < 2 ? PATTERNS[0] : PATTERNS[Math.floor(random() * PATTERNS.length)]
    let pitch = Math.floor(random() * 4)
    for (const off of pattern) {
      pitch = Math.max(0, Math.min(7, pitch + Math.floor(random() * 3)))
      notes.push({
        id: notes.length,
        t: Math.round(atBeat(base + off)),
        lane: 0,
        kind: INGREDIENTS[Math.floor(random() * INGREDIENTS.length)],
        group,
        pitch,
      })
    }
    notes.push({ id: notes.length, t: Math.round(atBeat(breadBeat)), lane: 1, kind: 'bread', group, pitch: 0 })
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

export function gainFor(judge: Judge, comboBefore: number) {
  return Math.round(POINTS[judge] * (1 + Math.min(comboBefore, MAX_COMBO_BONUS) * 0.025))
}

export interface Sandwich {
  layers: Ingredient[]
  broken: boolean
  done: boolean
}

export interface PlayerState {
  score: number
  combo: number
  maxCombo: number
  judged: (Judge | null)[]
  counts: Record<Judge, number>
  sandwiches: Sandwich[] // 依 group 編號
  completed: number
}

export type HitEvent =
  | { type: 'judge'; playerId: string; note: Note; judge: Judge; gain: number; completed: boolean; broke: boolean }
  | { type: 'stray'; playerId: string; lane: number; broke: boolean }

export class SandwichLogic {
  players = new Map<string, PlayerState>()
  readonly groups: number

  constructor(
    ids: string[],
    readonly notes: Note[],
    readonly wrongPenalty = STRAY_PENALTY,
  ) {
    this.groups = notes.length ? notes[notes.length - 1].group + 1 : 0
    ids.forEach((id) =>
      this.players.set(id, {
        score: 0,
        combo: 0,
        maxCombo: 0,
        judged: notes.map(() => null),
        counts: { perfect: 0, great: 0, good: 0, miss: 0 },
        sandwiches: Array.from({ length: this.groups }, () => ({ layers: [], broken: false, done: false })),
        completed: 0,
      }),
    )
  }

  /** 正在做的那一份：還沒判完的第一個音符所屬的組 */
  currentGroup(id: string, songMs: number): number {
    const p = this.players.get(id)
    if (!p) return -1
    for (let i = 0; i < this.notes.length; i++) {
      if (!p.judged[i] && this.notes[i].t >= songMs - WINDOW.good) return this.notes[i].group
    }
    return -1
  }

  private breakGroup(p: PlayerState, group: number): boolean {
    const s = p.sandwiches[group]
    if (!s || s.done || s.broken) return false
    s.broken = true
    return true
  }

  hit(id: string, lane: number, songMs: number): HitEvent | null {
    const p = this.players.get(id)
    if (!p || (lane !== 0 && lane !== 1)) return null
    let best = -1
    let bestDiff = Infinity
    for (let i = 0; i < this.notes.length; i++) {
      const n = this.notes[i]
      const diff = songMs - n.t
      if (diff < -WINDOW.good) break
      if (p.judged[i] || n.lane !== lane) continue
      if (Math.abs(diff) <= WINDOW.good && Math.abs(diff) < Math.abs(bestDiff)) {
        best = i
        bestDiff = diff
      }
    }
    if (best < 0) {
      p.combo = 0
      p.score = Math.max(0, p.score - this.wrongPenalty)
      // 右手亂壓吐司 = 蓋錯時機，正在做的這份散掉
      const broke = lane === 1 ? this.breakGroup(p, this.currentGroup(id, songMs)) : false
      return { type: 'stray', playerId: id, lane, broke }
    }
    const note = this.notes[best]
    const judge = judgeOffset(bestDiff)
    const gain = gainFor(judge, p.combo)
    p.judged[best] = judge
    p.counts[judge]++
    p.combo++
    p.maxCombo = Math.max(p.maxCombo, p.combo)
    p.score += gain
    const s = p.sandwiches[note.group]
    let completed = false
    if (note.kind === 'bread') {
      if (!s.broken && s.layers.length > 0) {
        s.done = true
        completed = true
        p.completed++
        p.score += SANDWICH_BONUS
      }
    } else if (!s.broken) {
      s.layers.push(note.kind)
    }
    return { type: 'judge', playerId: id, note, judge, gain: gain + (completed ? SANDWICH_BONUS : 0), completed, broke: false }
  }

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
        const broke = note.kind === 'bread' ? this.breakGroup(p, note.group) : false
        out.push({ type: 'judge', playerId: id, note, judge: 'miss', gain: 0, completed: false, broke })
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
    this.players.forEach((p, id) => (out[id] = `${p.completed} 份三明治 · 最大連擊 ${p.maxCombo} · ${p.score} 分`))
    return out
  }
}
