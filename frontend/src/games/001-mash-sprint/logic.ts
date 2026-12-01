/**
 * 001 極速連打：純規則，不碰畫面。
 * - 每按一下前進一步，同一人兩下間隔小於 MIN_GAP_MS 不算（擋自動連點與重送）
 * - 先跑完 FINISH 步的人記下抵達時間；全員抵達或時間到就結束
 * - 原始分數：抵達者 = FINISH + 剩餘秒數（越早越高，一定高過沒抵達的人）；沒抵達 = 步數
 */
export const FINISH = 100
export const MIN_GAP_MS = 45

export interface Runner {
  steps: number
  lastPressAt: number
  finishedAt: number | null // 遊戲時間（秒）
}

export class MashSprintLogic {
  runners = new Map<string, Runner>()

  constructor(
    ids: string[],
    readonly duration: number,
  ) {
    ids.forEach((id) => this.runners.set(id, { steps: 0, lastPressAt: -Infinity, finishedAt: null }))
  }

  /** atMs：輸入發生的時間（毫秒，用伺服器時鐘）；gameTime：目前遊戲時間（秒）。回傳是否算數 */
  press(id: string, atMs: number, gameTime: number): boolean {
    const r = this.runners.get(id)
    if (!r || r.finishedAt !== null || this.isOver(gameTime)) return false
    if (atMs - r.lastPressAt < MIN_GAP_MS) return false
    r.lastPressAt = atMs
    r.steps += 1
    if (r.steps >= FINISH) r.finishedAt = gameTime
    return true
  }

  isOver(gameTime: number) {
    if (gameTime >= this.duration) return true
    return [...this.runners.values()].every((r) => r.finishedAt !== null)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.runners.forEach((r, id) => {
      out[id] = r.finishedAt !== null ? FINISH + Math.round((this.duration - r.finishedAt) * 100) / 100 : r.steps
    })
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.runners.forEach((r, id) => {
      out[id] = r.finishedAt !== null ? `${r.finishedAt.toFixed(2)} 秒抵達` : `${r.steps} 步`
    })
    return out
  }
}
