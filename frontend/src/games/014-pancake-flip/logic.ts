/**
 * 014 煎餅翻翻：純規則，不碰畫面。
 * - 每人一個平底鍋。往上揮動，力道（power 0..1）決定翻起高度與轉幾圈：
 *   - power < FLIP_MIN：太小，煎餅跳一下又落回同一面（不算），WEAK_BUSY 秒後才能再翻
 *   - FLIP_MIN ≤ power ≤ FLIP_MAX：剛好翻一面並接住，+1；PERFECT_MIN～PERFECT_MAX 是完美翻面，再 +0.5
 *   - power > FLIP_MAX：太大，煎餅飛出鍋外掉了，換一片新的要 DROP_BUSY 秒
 * - 每次翻面後有 FLIP_BUSY 秒落下動畫，期間揮動不算
 * - 原始分數 = 成功翻面次數 + 完美次數 × 0.5；時間到結束
 */
export const FLIP_MIN = 0.35
export const FLIP_MAX = 0.65
export const PERFECT_MIN = 0.45
export const PERFECT_MAX = 0.55
export const PERFECT_BONUS = 0.5
export const FLIP_BUSY = 0.8
export const WEAK_BUSY = 0.8
export const DROP_BUSY = 1.5

export type FlipKind = 'weak' | 'flip' | 'perfect' | 'drop'

export interface FlipEvent {
  kind: FlipKind
  power: number
  at: number // 遊戲時間（秒）
}

export interface Pan {
  flips: number
  perfects: number
  drops: number
  busyUntil: number
  /** 目前朝上的是第幾面（每次成功翻面 +1，畫面用來換顏色） */
  side: number
  last: FlipEvent | null
}

export function classify(power: number): FlipKind {
  if (power < FLIP_MIN) return 'weak'
  if (power > FLIP_MAX) return 'drop'
  if (power >= PERFECT_MIN && power <= PERFECT_MAX) return 'perfect'
  return 'flip'
}

export function busyFor(kind: FlipKind, dropBusy = DROP_BUSY) {
  return kind === 'drop' ? dropBusy : kind === 'weak' ? WEAK_BUSY : FLIP_BUSY
}

export class PancakeLogic {
  pans = new Map<string, Pan>()

  constructor(
    ids: string[],
    readonly duration: number,
    readonly dropBusy = DROP_BUSY,
  ) {
    ids.forEach((id) => this.pans.set(id, { flips: 0, perfects: 0, drops: 0, busyUntil: 0, side: 0, last: null }))
  }

  /** 揮動一次。gameTime：遊戲時間（秒）。回傳結果，不算（動畫中、時間到、不在名單）回傳 null */
  swing(id: string, power: number, gameTime: number): FlipEvent | null {
    const pan = this.pans.get(id)
    if (!pan || this.isOver(gameTime) || gameTime < pan.busyUntil) return null
    const p = Math.max(0, Math.min(1, Number.isFinite(power) ? power : 0))
    const kind = classify(p)
    if (kind === 'flip' || kind === 'perfect') {
      pan.flips += 1
      pan.side += 1
      if (kind === 'perfect') pan.perfects += 1
    } else if (kind === 'drop') {
      pan.drops += 1
    }
    pan.busyUntil = gameTime + busyFor(kind, this.dropBusy)
    pan.last = { kind, power: p, at: gameTime }
    return pan.last
  }

  score(id: string) {
    const pan = this.pans.get(id)
    return pan ? pan.flips + pan.perfects * PERFECT_BONUS : 0
  }

  isOver(gameTime: number) {
    return gameTime >= this.duration
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.pans.forEach((_, id) => (out[id] = this.score(id)))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.pans.forEach((p, id) => {
      out[id] = `翻 ${p.flips} 次・完美 ${p.perfects}・掉 ${p.drops}`
    })
    return out
  }
}

/** A weak flick lifts the pancake without overturning it. */
export function weakLift(power: number) {
  return 0.85 * Math.pow(Math.max(0, Math.min(1, power / FLIP_MIN)), 1.5)
}
