/**
 * 026 跳繩大賽：純規則，不碰畫面。時間一律是「遊戲時間（秒）」。
 * - 全員同一條大繩，繩子在 beats[k] 甩到腳下；間隔從 1.4 秒逐拍縮短到 0.6 秒
 * - 按「跳」= 起跳，滯空 AIR 秒，滯空中再按無效
 * - 某一拍安全 ⇔ 有一次起跳落在該拍 ±WINDOW 內；按下命中有效視窗當下即刻記分過關（不必苦等 GRACE 結束）
 * - 太早跳（落地後繩子才到）或沒跳 = 該玩家個別絆倒淘汰，不影響已過關者繼續往下跳
 * - 直到全員淘汰或時間到才結束，存活者可一路挑戰更高速度與最高連跳次數！
 */
export const WINDOW = 0.24
export const AIR = 0.44
export const GRACE = 0.16
export const FIRST_BEAT = 2.5
export const START_INTERVAL = 1.4
export const END_INTERVAL = 0.6
export const RAMP_BEATS = 30

export function intervalAfter(k: number, rampBeats = RAMP_BEATS) {
  const r = Math.min(1, k / rampBeats)
  return START_INTERVAL + (END_INTERVAL - START_INTERVAL) * r
}

/** 所有能在時限內結算完的拍子 */
export function makeBeats(duration: number, rampBeats = RAMP_BEATS): number[] {
  const out: number[] = []
  let t = FIRST_BEAT
  let k = 0
  while (t + WINDOW + GRACE <= duration) {
    out.push(t)
    t += intervalAfter(k, rampBeats)
    k++
  }
  return out
}

export interface Jumper {
  lastJump: number
  jumps: number[]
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
  ) {
    this.beats = makeBeats(duration, rampBeats)
    ids.forEach((id) =>
      this.jumpers.set(id, {
        lastJump: -Infinity,
        jumps: [],
        clearedBeats: new Set<number>(),
        cleared: 0,
        outAt: null,
      }),
    )
  }

  /** t：按下的瞬間（遊戲時間）。回傳是否起跳與是否當下即時過關 */
  pressDetailed(id: string, t: number, now: number): PressResult {
    const j = this.jumpers.get(id)
    if (!j || j.outAt !== null || this.isOver(now)) {
      return { jumped: false, clearedBeat: null, cleared: j?.cleared ?? 0 }
    }
    if (t < j.lastJump + AIR) {
      return { jumped: false, clearedBeat: null, cleared: j.cleared }
    }
    j.lastJump = t
    j.jumps.push(t)
    if (j.jumps.length > 8) j.jumps.shift()

    // 即時過關判定：落在任一尚未結算拍點的 ±WINDOW 內，立刻加分過關，不等 GRACE！
    let clearedBeat: number | null = null
    for (let k = this.resolved; k < this.beats.length; k++) {
      const b = this.beats[k]
      if (b - t > WINDOW + 1e-9) break
      if (Math.abs(t - b) <= WINDOW + 1e-9 && !j.clearedBeats.has(k)) {
        j.clearedBeats.add(k)
        j.cleared++
        clearedBeat = k
        break
      }
    }
    return { jumped: true, clearedBeat, cleared: j.cleared }
  }

  /** 相容舊介面：回傳是否起跳 */
  press(id: string, t: number, now: number): boolean {
    return this.pressDetailed(id, t, now).jumped
  }

  isAirborne(id: string, now: number) {
    const j = this.jumpers.get(id)
    return !!j && now >= j.lastJump && now < j.lastJump + AIR
  }

  /** 推進結算；只把該拍未跳過的玩家個別淘汰，已過關的人繼續往下跳 */
  update(now: number): string[] {
    const outs: string[] = []
    while (this.resolved < this.beats.length && now >= this.beats[this.resolved] + WINDOW + GRACE) {
      if (this.isOver(now) && now < this.duration) break
      const k = this.resolved
      const b = this.beats[k]
      this.jumpers.forEach((j, id) => {
        if (j.outAt !== null) return
        if (j.clearedBeats.has(k)) return
        if (j.jumps.some((s) => Math.abs(s - b) <= WINDOW + 1e-9)) {
          j.clearedBeats.add(k)
          j.cleared++
        } else {
          j.outAt = b
          outs.push(id)
        }
      })
      this.resolved++
    }
    return outs
  }

  alive() {
    return [...this.jumpers.entries()].filter(([, j]) => j.outAt === null).map(([id]) => id)
  }

  /** 只有全員都淘汰或時間到才結束；存活者不會因為別人淘汰而被強制中斷 */
  isOver(now: number) {
    if (now >= this.duration) return true
    return this.alive().length === 0
  }

  /** 提示直接使用判定拍點，不受繩速或相位影響。 */
  jumpCue(now: number): 'jump' | 'ready' | 'wait' {
    if (this.beats.some((b) => Math.abs(now - b) <= WINDOW + 1e-9)) return 'jump'
    if (this.beats.some((b) => b - now > WINDOW && b - now <= WINDOW + 0.25)) return 'ready'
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
    return { phase: Math.max(minPhase, Math.min(1, (now - prev) / (next - prev))), index: k, interval: next - prev }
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
