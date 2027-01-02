/**
 * 025 記憶燈號：純規則，不碰畫面。
 * - 4 顆燈 r/g/b/y；第一輪 3 個燈，之後每輪在同一串尾端 +1
 * - 全員同時依序按出；按錯一顆（或時間內沒按完）就出局，之後只能觀看，但保留已得分數
 * - 全部按對 = 過關；分數 = 最後過關的序列長度 + 速度小數 clamp(8 − 秒數, 0, 8) / 10（最多 +0.8，不會跨到下一個長度）
 * - 每輪結束後還在的人繼續，直到剩 0 人或時間到
 */
export const COLORS = ['r', 'g', 'b', 'y'] as const
export type Color = (typeof COLORS)[number]
export const START_LENGTH = 3
export const LIGHT_ON = 0.5
export const LIGHT_GAP = 0.15

/** 本輪示範總秒數 */
export function showSeconds(length: number) {
  return length * (LIGHT_ON + LIGHT_GAP)
}

/** 本輪作答時限（秒） */
export function answerSeconds(length: number) {
  return 2 + 0.9 * length
}

export function speedBonus(seconds: number) {
  return Math.round((Math.max(0, Math.min(8, 8 - seconds)) / 10) * 100) / 100
}

export type Status = 'playing' | 'passed' | 'out'
export type PressResult = 'ok' | 'pass' | 'fail' | 'ignored'

export class MemoryLightsLogic {
  seq: Color[] = []
  round = 0
  open = false
  status = new Map<string, Status>()
  progress = new Map<string, number>()
  best = new Map<string, number>()
  bestLength = new Map<string, number>()
  roundTime = new Map<string, number>()
  alive: Set<string>

  constructor(
    readonly ids: string[],
    private rnd: () => number,
    readonly sequenceLength = START_LENGTH,
  ) {
    ids.forEach((id) => {
      this.best.set(id, 0)
      this.bestLength.set(id, 0)
    })
    this.alive = new Set(ids)
    for (let i = 0; i < this.sequenceLength - 1; i++) this.seq.push(this.randomColor())
  }

  private randomColor(): Color {
    return COLORS[Math.floor(this.rnd() * COLORS.length)]
  }

  get length() {
    return this.seq.length
  }

  /** 開新一輪：序列 +1，還在的人重新開始 */
  startRound() {
    this.round += 1
    this.seq.push(this.randomColor())
    this.progress.clear()
    this.roundTime.clear()
    this.status.clear()
    this.ids.forEach((id) => this.status.set(id, this.alive.has(id) ? 'playing' : 'out'))
    this.open = false
  }

  openInput() {
    this.open = true
  }

  /** elapsedSec：本輪開放作答後經過的秒數（用伺服器時鐘換算） */
  press(id: string, color: string, elapsedSec: number): PressResult {
    if (!this.open || this.status.get(id) !== 'playing') return 'ignored'
    const idx = this.progress.get(id) ?? 0
    if (color !== this.seq[idx]) {
      this.status.set(id, 'out')
      this.alive.delete(id)
      return 'fail'
    }
    this.progress.set(id, idx + 1)
    if (idx + 1 < this.seq.length) return 'ok'
    this.status.set(id, 'passed')
    this.roundTime.set(id, elapsedSec)
    this.best.set(id, this.seq.length + speedBonus(elapsedSec))
    this.bestLength.set(id, this.seq.length)
    return 'pass'
  }

  /** 本輪是否所有人都已過關或出局 */
  roundSettled() {
    return [...this.status.values()].every((s) => s !== 'playing')
  }

  /** 收卷：時間到還沒按完的人出局 */
  closeRound() {
    this.open = false
    this.status.forEach((s, id) => {
      if (s === 'playing') {
        this.status.set(id, 'out')
        this.alive.delete(id)
      }
    })
  }

  get over() {
    return this.alive.size === 0
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.best.forEach((v, id) => (out[id] = v))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.bestLength.forEach((len, id) => (out[id] = len ? `記住 ${len} 個燈・${Number(this.best.get(id)!.toFixed(3))} 分` : this.alive.has(id) ? '還沒過關' : '第一輪就出局'))
    return out
  }
}
