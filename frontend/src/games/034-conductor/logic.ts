/**
 * 034 小小指揮家：純規則，不碰畫面。
 * - 節拍表：第 FIRST_BEAT 秒開始，BPM 從 BPM_START 線性加快到 BPM_END
 * - 玩家揮動的時間（遊戲時間）和最近的拍點比較：
 *   ≤ PERFECT_MS 完美 3 分、≤ GOOD_MS 好 2 分、≤ OK_MS 普通 1 分
 * - 同一拍只算一次；離拍太遠或重複打同一拍算「亂揮」，連擊歸零
 * - 某一拍過了 OK_MS + LATE_GRACE_MS 都沒打到就算漏拍，連擊歸零（寬限是為了等網路延遲的輸入）
 * - 連擊（含這一拍）≥ COMBO_BONUS_AT 時每拍額外 +1
 */
export const FIRST_BEAT = 1
export const BPM_START = 90
export const BPM_END = 120
export const PERFECT_MS = 80
export const GOOD_MS = 160
export const OK_MS = 250
export const LATE_GRACE_MS = 150
export const COMBO_BONUS_AT = 10

export type Grade = 'perfect' | 'good' | 'ok' | 'miss'

export interface Hit {
  grade: Grade
  points: number
  combo: number
  beat: number // 拍點索引；亂揮時是最近的拍
  offsetMs: number // 正值 = 太晚
}

export interface Musician {
  score: number
  combo: number
  maxCombo: number
  perfect: number
  good: number
  ok: number
  misses: number
  hit: Set<number>
  next: number // 第一個還沒結算的拍點
  last: Hit | null
  lastAt: number // 最近一次判定的遊戲時間
}

export function bpmAt(t: number, duration: number) {
  return BPM_START + (BPM_END - BPM_START) * Math.max(0, Math.min(1, t / duration))
}

/** 拍點時間表（遊戲時間，秒） */
export function beatSchedule(duration: number): number[] {
  const out: number[] = []
  let t = FIRST_BEAT
  while (t <= duration - 0.3) {
    out.push(Math.round(t * 10000) / 10000)
    t += 60 / bpmAt(t, duration)
  }
  return out
}

export function gradeOf(absMs: number): Grade {
  if (absMs <= PERFECT_MS) return 'perfect'
  if (absMs <= GOOD_MS) return 'good'
  if (absMs <= OK_MS) return 'ok'
  return 'miss'
}

const BASE: Record<Grade, number> = { perfect: 3, good: 2, ok: 1, miss: 0 }

export class ConductorLogic {
  musicians = new Map<string, Musician>()
  readonly beats: number[]

  constructor(
    ids: string[],
    readonly duration: number,
    measuredBeats?: number[],
    readonly comboAt = COMBO_BONUS_AT,
  ) {
    this.beats = measuredBeats ?? beatSchedule(duration)
    ids.forEach((id) =>
      this.musicians.set(id, { score: 0, combo: 0, maxCombo: 0, perfect: 0, good: 0, ok: 0, misses: 0, hit: new Set(), next: 0, last: null, lastAt: -9 }),
    )
  }

  /** 離 t 最近的拍點索引 */
  nearestBeat(t: number) {
    const b = this.beats
    if (!b.length) return -1
    let lo = 0
    let hi = b.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (b[mid] < t) lo = mid + 1
      else hi = mid
    }
    if (lo > 0 && Math.abs(b[lo - 1] - t) <= Math.abs(b[lo] - t)) return lo - 1
    return lo
  }

  /** 把 m.next 到 end（不含）之間沒打到的拍算成漏拍 */
  private settleUpTo(m: Musician, end: number) {
    while (m.next < end) {
      if (!m.hit.has(m.next)) {
        m.combo = 0
        m.misses += 1
      }
      m.next += 1
    }
  }

  /** inputT：揮動發生的遊戲時間（秒）；now：目前遊戲時間。回傳判定，不算數（結束、非名單）回傳 null */
  swing(id: string, inputT: number, now: number): Hit | null {
    const m = this.musicians.get(id)
    if (!m || this.isOver(now)) return null
    let idx = this.nearestBeat(inputT)
    if (idx < 0) return null
    let offsetMs = Math.round((inputT - this.beats[idx]) * 1000)
    let grade = gradeOf(Math.abs(offsetMs))
    // 連續快揮稍微提早時，幾何最近拍可能是剛打過的前一拍；
    // 先檢查相鄰尚未判定且仍在 OK_MS 內的拍點，避免把提早揮下一拍誤判成重複亂揮。
    if (m.hit.has(idx) || idx < m.next) {
      let altIdx = -1
      let altAbs = Infinity
      for (let j = Math.max(m.next, idx - 1); j <= Math.min(this.beats.length - 1, idx + 1); j++) {
        if (j === idx || m.hit.has(j)) continue
        const off = Math.abs(Math.round((inputT - this.beats[j]) * 1000))
        if (off <= OK_MS && off < altAbs) {
          altAbs = off
          altIdx = j
        }
      }
      if (altIdx >= 0) {
        idx = altIdx
        offsetMs = Math.round((inputT - this.beats[idx]) * 1000)
        grade = gradeOf(Math.abs(offsetMs))
      } else if (grade !== 'miss') {
        grade = 'miss' // 同一拍只算一次
      }
    }
    let hit: Hit
    if (grade === 'miss') {
      m.combo = 0
      hit = { grade, points: 0, combo: 0, beat: idx, offsetMs }
    } else {
      this.settleUpTo(m, idx) // 先前漏掉的拍先結算
      m.hit.add(idx)
      m.next = idx + 1
      m.combo += 1
      m.maxCombo = Math.max(m.maxCombo, m.combo)
      m[grade] += 1
      const points = BASE[grade] + (m.combo >= this.comboAt ? 1 : 0)
      m.score += points
      hit = { grade, points, combo: m.combo, beat: idx, offsetMs }
    }
    m.last = hit
    m.lastAt = now
    return hit
  }

  /** 每格呼叫：已過寬限期的拍點沒打到就算漏拍 */
  resolve(now: number) {
    const limit = now - (OK_MS + LATE_GRACE_MS) / 1000
    let end = 0
    while (end < this.beats.length && this.beats[end] < limit) end++
    this.musicians.forEach((m) => this.settleUpTo(m, end))
  }

  isOver(now: number) {
    return now >= this.duration
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.musicians.forEach((m, id) => (out[id] = m.score))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.musicians.forEach((m, id) => {
      out[id] = `${m.score} 分（完美 ${m.perfect}／好 ${m.good}／普通 ${m.ok}，最高連擊 ${m.maxCombo}）`
    })
    return out
  }
}
