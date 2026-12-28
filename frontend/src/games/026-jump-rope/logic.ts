/** 掃腳時仍在空中即安全。晚按容差使用遊戲秒，封包寬限使用實際秒。 */
export const AIR = 0.44
export const RECOVERY = 0.12
const MIN_PRESS_GAP = 0.32
export const WINDOW = 0.20
export const GRACE = 0.40
/** 淘汰後仍接受「準時按、但封包晚到」的寬限（實際秒，從有效視窗結束起算）。判定只看按下的時刻，不放寬跳躍時機。 */
export const LATE = 1.0

function clears(t: number, beat: number) {
  return t + AIR > beat && t <= beat + WINDOW + 1e-9
}

export const FIRST_BEAT = 2.5
export const START_INTERVAL = 1.4
export const END_INTERVAL = 0.6
export const RAMP_BEATS = 30

export function intervalAfter(k: number, rampBeats = RAMP_BEATS) {
  const r = Math.min(1, k / rampBeats)
  return START_INTERVAL + (END_INTERVAL - START_INTERVAL) * r
}

/** 所有能在時限內結算完的拍子 */
export function makeBeats(duration: number, rampBeats = RAMP_BEATS, grace = GRACE): number[] {
  const out: number[] = []
  let t = FIRST_BEAT
  let k = 0
  while (t + WINDOW + grace <= duration) {
    out.push(t)
    t += intervalAfter(k, rampBeats)
    k++
  }
  return out
}

export interface Jumper {
  lastPress: number
  lastJump: number
  attemptedBeat: number
  miss: '太早' | '太晚' | '沒跳' | null
  /** 已經即時或結算判定過關的拍子索引，避免重複計分 */
  clearedBeats: Set<number>
  cleared: number
  outAt: number | null
}

export interface PressResult {
  jumped: boolean
  /** 若按下當下即落在某拍有效視窗內，立即回傳剛過關的拍索引，讓畫面與手機 0ms 即時回饋 */
  clearedBeat: number | null
  cleared: number
  /** 這一下準時按、但封包在淘汰後才到，已撤回淘汰 */
  revived?: boolean
}

export class JumpRopeLogic {
  readonly beats: number[]
  jumpers = new Map<string, Jumper>()
  /** 下一個要結算淘汰的拍子 */
  resolved = 0

  constructor(
    ids: string[],
    readonly duration: number,
    rampBeats = RAMP_BEATS,
    readonly grace = GRACE,
    readonly late = (LATE / GRACE) * grace,
  ) {
    this.beats = makeBeats(duration, rampBeats, grace)
    ids.forEach((id) =>
      this.jumpers.set(id, {
        lastPress: -Infinity,
        lastJump: -Infinity,
        attemptedBeat: -1,
        miss: null,
        clearedBeats: new Set<number>(),
        cleared: 0,
        outAt: null,
      }),
    )
  }

  // 最快時兩個視窗可重疊 40ms。先等這拍自己的按鍵，沒有才補認上一跳。
  private creditOverlap(j: Jumper, t: number) {
    const beat = this.beats[j.cleared]
    if (j.attemptedBeat !== j.cleared - 1) return
    if (beat !== undefined && t > beat + WINDOW + 1e-9 && j.lastJump <= beat && j.lastJump + AIR > beat) {
      j.clearedBeats.add(j.cleared)
      j.cleared++
    }
  }

  /** t：按下的瞬間（遊戲時間）。回傳是否起跳與是否當下即時過關 */
  pressDetailed(id: string, t: number, now: number): PressResult {
    const j = this.jumpers.get(id)
    if (!j || this.isOver(now) || (j.outAt !== null && this.isFinal(id, now))) {
      return { jumped: false, clearedBeat: null, cleared: j?.cleared ?? 0 }
    }
    // 持續連按不能在每次落地時自動起跳，須停一下再按。
    const gap = t - j.lastPress
    if (Number.isFinite(t) && gap > 0) j.lastPress = t
    if (!Number.isFinite(t) || gap < MIN_PRESS_GAP || t < j.lastJump + AIR + RECOVERY - 1e-9) {
      return { jumped: false, clearedBeat: null, cleared: j.cleared }
    }
    // 只能過下一個未得分的拍子，避免等候封包時跳過漏拍，偷算下一分。
    this.creditOverlap(j, t)
    const k = j.cleared
    // 一圈只起跳一次。首圈轉動前可試跳，不消耗正式機會。
    if (j.attemptedBeat === k) return { jumped: false, clearedBeat: null, cleared: j.cleared }
    if (t >= FIRST_BEAT - START_INTERVAL) j.attemptedBeat = k
    j.lastJump = t
    const beat = this.beats[k]
    let clearedBeat: number | null = null
    if (beat !== undefined && clears(t, beat) && now <= beat + WINDOW + (j.outAt === null ? this.grace : this.late)) {
      j.clearedBeats.add(k)
      j.cleared++
      clearedBeat = k
    }
    const revived = clearedBeat !== null && j.outAt !== null
    if (revived) {
      // 等封包期間又結算過的下一拍也還沒過：先維持淘汰，等那一下的封包
      const waiting = j.cleared < this.resolved
      j.outAt = waiting ? this.beats[j.cleared] : null
      if (!waiting) j.miss = null
    }
    return { jumped: true, clearedBeat, cleared: j.cleared, revived: revived && j.outAt === null }
  }

  /** 相容舊介面：回傳是否起跳 */
  press(id: string, t: number, now: number): boolean {
    return this.pressDetailed(id, t, now).jumped
  }

  /** 淘汰已定案：連晚到的封包也不可能再撤回 */
  isFinal(id: string, now: number) {
    const outAt = this.jumpers.get(id)?.outAt
    return outAt !== undefined && outAt !== null && now > outAt + WINDOW + this.late
  }

  isAirborne(id: string, now: number) {
    const j = this.jumpers.get(id)
    return !!j && now >= j.lastJump && now < j.lastJump + AIR
  }

  /** 推進結算；只把該拍未跳過的玩家個別淘汰，已過關的人繼續往下跳 */
  update(now: number): string[] {
    const outs: string[] = []
    while (this.resolved < this.beats.length && now >= this.beats[this.resolved] + WINDOW + this.grace) {
      if (this.isOver(now) && now < this.duration) break
      const k = this.resolved
      const b = this.beats[k]
      this.jumpers.forEach((j, id) => {
        if (j.outAt !== null) return
        if (j.clearedBeats.has(k)) return
        this.creditOverlap(j, now)
        if (j.clearedBeats.has(k)) return
        const previous = k === 0 ? -Infinity : this.beats[k - 1] + WINDOW
        j.miss = j.lastJump <= previous ? '沒跳' : j.lastJump < b ? '太早' : '太晚'
        j.outAt = b
        outs.push(id)
      })
      this.resolved++
    }
    return outs
  }

  alive() {
    return [...this.jumpers.entries()].filter(([, j]) => j.outAt === null).map(([id]) => id)
  }

  /** 只有全員都淘汰定案或時間到才結束；存活者不會因為別人淘汰而被強制中斷 */
  isOver(now: number) {
    if (now >= this.duration) return true
    return [...this.jumpers.keys()].every((id) => this.isFinal(id, now))
  }

  /** 提示直接使用判定拍點，不受繩速或相位影響。 */
  jumpCue(now: number): 'jump' | 'ready' | 'wait' {
    if (this.beats.some((b) => clears(now, b))) return 'jump'
    if (this.beats.some((b) => b - now <= AIR + 0.25 && b > now)) return 'ready'
    return 'wait'
  }

  /** 繩子目前的相位：0 = 在腳下，0.5 = 在頭頂 */
  ropePhase(now: number) {
    let k = 0
    while (k < this.beats.length && this.beats[k] <= now) k++
    const prev = k === 0 ? FIRST_BEAT - START_INTERVAL : this.beats[k - 1]
    const next = k < this.beats.length ? this.beats[k] : prev + END_INTERVAL
    // 首拍前由頭頂等待，不在 0～1.1 秒製造不存在的掃腳拍。
    const minPhase = k === 0 ? 0.5 : 0
    // 最後一拍後停在頭頂，不再掃過沒有計分的下一圈。
    const maxPhase = k === this.beats.length ? 0.5 : 1
    return { phase: Math.max(minPhase, Math.min(maxPhase, (now - prev) / (next - prev))), index: k, interval: next - prev }
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.jumpers.forEach((j, id) => (out[id] = j.cleared))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.jumpers.forEach((j, id) => {
      out[id] = j.outAt !== null ? `跳 ${j.cleared} 下・${j.outAt.toFixed(1)} 秒淘汰` : `跳 ${j.cleared} 下・撐到最後`
    })
    return out
  }
}
