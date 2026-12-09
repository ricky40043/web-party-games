/**
 * 017 紅綠燈：純規則，不碰畫面。
 * - 燈號依序 綠 → 黃 → 紅 → 綠…，綠 1.5～4 秒、黃 0.6 秒、紅 1～3 秒；序列由回合亂數產生，所有人共用
 * - 綠燈、黃燈時按一下前進 1 步；紅燈時按就退回起點
 * - 燈號以「按下的時間」判斷；紅燈剛亮的 GRACE 秒內按的不算（人看到要反應時間），不前進也不罰
 * - 先到 FINISH 步記下抵達時間；全員抵達或時間到結束
 * - 原始分數：抵達者 = FINISH + 剩餘秒數（越早越高）；沒抵達 = 步數
 */
export const FINISH = 60
export const GRACE = 0.15
export const MIN_GAP_MS = 45
export const YELLOW = 0.6

export type Light = 'green' | 'yellow' | 'red'

export interface Segment {
  light: Light
  start: number // 遊戲秒
  end: number
}

export interface Walker {
  steps: number
  best: number
  penalties: number
  lastPressAt: number
  finishedAt: number | null
}

/** 產生涵蓋 0～until 秒的燈號序列，從綠燈開始 */
export function makeSchedule(random: () => number, until: number): Segment[] {
  const out: Segment[] = []
  let t = 0
  while (t < until) {
    const g = 1.5 + random() * 2.5
    out.push({ light: 'green', start: t, end: t + g })
    t += g
    out.push({ light: 'yellow', start: t, end: t + YELLOW })
    t += YELLOW
    const r = 1 + random() * 2
    out.push({ light: 'red', start: t, end: t + r })
    t += r
  }
  return out
}

export type PressOutcome = 'step' | 'finish' | 'penalty' | 'grace' | 'ignored'

export class RedLightLogic {
  walkers = new Map<string, Walker>()

  constructor(
    ids: string[],
    readonly duration: number,
    readonly schedule: Segment[],
    readonly finish: number = FINISH,
  ) {
    ids.forEach((id) => this.walkers.set(id, { steps: 0, best: 0, penalties: 0, lastPressAt: -Infinity, finishedAt: null }))
  }

  segmentAt(t: number): Segment {
    for (const s of this.schedule) if (t < s.end) return s
    return this.schedule[this.schedule.length - 1]
  }

  lightAt(t: number): Light {
    return this.segmentAt(Math.max(0, t)).light
  }

  /**
   * pressAt：按下的遊戲時間（秒，由伺服器時鐘換算）；gameTime：現在的遊戲時間（秒）
   */
  press(id: string, pressAt: number, gameTime: number): PressOutcome {
    const w = this.walkers.get(id)
    if (!w || w.finishedAt !== null || this.isOver(gameTime)) return 'ignored'
    const atMs = pressAt * 1000
    if (atMs - w.lastPressAt < MIN_GAP_MS) return 'ignored'
    w.lastPressAt = atMs
    const seg = this.segmentAt(Math.max(0, pressAt))
    if (seg.light === 'red') {
      if (pressAt - seg.start < GRACE) return 'grace'
      w.steps = 0
      w.penalties += 1
      return 'penalty'
    }
    w.steps += 1
    w.best = Math.max(w.best, w.steps)
    if (w.steps >= this.finish) {
      w.finishedAt = gameTime
      return 'finish'
    }
    return 'step'
  }

  isOver(gameTime: number) {
    if (gameTime >= this.duration) return true
    return [...this.walkers.values()].every((w) => w.finishedAt !== null)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.walkers.forEach((w, id) => {
      out[id] = w.finishedAt !== null ? this.finish + Math.round((this.duration - w.finishedAt) * 100) / 100 : w.steps
    })
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.walkers.forEach((w, id) => {
      const pen = w.penalties ? `，被罰 ${w.penalties} 次` : ''
      out[id] = (w.finishedAt !== null ? `${w.finishedAt.toFixed(2)} 秒抵達` : `${w.steps} 步`) + pen
    })
    return out
  }
}
