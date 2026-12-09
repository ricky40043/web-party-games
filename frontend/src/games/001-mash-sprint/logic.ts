/**
 * 001 極速連打：純規則，不碰畫面。
 * - 每按一下前進一步，同一人兩下間隔小於 MIN_GAP_MS 不算（擋自動連點與重送）
 * - 先跑完 FINISH 步的人記下抵達時間；全員抵達或時間到就結束比賽（之後進入 3D 頒獎台演出）
 * - 原始分數：抵達者 = FINISH + 剩餘秒數（越早越高，一定高過沒抵達的人）；沒抵達 = 步數
 * - 追蹤近 1 秒連打頻率，驅動 3D 跑步動畫速率與衝刺煙塵/速度線特效
 */
export const FINISH = 100
export const MIN_GAP_MS = 45

export interface Runner {
  steps: number
  lastPressAt: number
  finishedAt: number | null // 遊戲時間（秒）
  recentPressMs: number[]
}

export interface RankEntry {
  id: string
  rank: number
  steps: number
  progress: number
  finishedAt: number | null
  score: number
}

export class MashSprintLogic {
  runners = new Map<string, Runner>()
  firstFinisherId: string | null = null
  firstFinishedAt: number | null = null

  constructor(
    readonly ids: string[],
    readonly duration: number,
    readonly finish: number = FINISH,
  ) {
    ids.forEach((id) =>
      this.runners.set(id, {
        steps: 0,
        lastPressAt: -Infinity,
        finishedAt: null,
        recentPressMs: [],
      }),
    )
  }

  /** atMs：輸入發生的時間（毫秒，用伺服器時鐘）；gameTime：目前遊戲時間（秒）。回傳是否算數 */
  press(id: string, atMs: number, gameTime: number): boolean {
    const r = this.runners.get(id)
    if (!r || r.finishedAt !== null || this.isOver(gameTime)) return false
    if (atMs - r.lastPressAt < MIN_GAP_MS) return false
    r.lastPressAt = atMs
    r.steps += 1
    r.recentPressMs.push(atMs)
    // 只保留近 1.2 秒的連打紀錄
    const cutoff = atMs - 1200
    while (r.recentPressMs.length > 0 && r.recentPressMs[0] < cutoff) {
      r.recentPressMs.shift()
    }
    if (r.steps >= this.finish) {
      r.finishedAt = gameTime
      if (this.firstFinisherId === null) {
        this.firstFinisherId = id
        this.firstFinishedAt = gameTime
      }
    }
    return true
  }

  /** 取得該玩家近 1 秒內的連打速率（次/秒），用來動態調整跑步動畫與特效 */
  tapRate(id: string, nowMs: number): number {
    const r = this.runners.get(id)
    if (!r) return 0
    const cutoff = nowMs - 1000
    let count = 0
    for (let i = r.recentPressMs.length - 1; i >= 0; i--) {
      if (r.recentPressMs[i] >= cutoff) count++
      else break
    }
    return count
  }

  isOver(gameTime: number) {
    if (gameTime >= this.duration) return true
    if (this.runners.size === 0) return true
    return [...this.runners.values()].every((r) => r.finishedAt !== null)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.runners.forEach((r, id) => {
      out[id] = r.finishedAt !== null ? this.finish + Math.round((this.duration - r.finishedAt) * 100) / 100 : r.steps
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

  /** 即時排名（同分同名次） */
  rankings(): RankEntry[] {
    const s = this.scores()
    const list = this.ids.map((id) => {
      const r = this.runners.get(id)!
      return {
        id,
        rank: 1,
        steps: r.steps,
        progress: Math.min(1, r.steps / this.finish),
        finishedAt: r.finishedAt,
        score: s[id] ?? 0,
      }
    })
    list.sort((a, b) => b.score - a.score)
    for (let i = 0; i < list.length; i++) {
      list[i].rank = i > 0 && list[i].score === list[i - 1].score ? list[i - 1].rank : i + 1
    }
    return list
  }
}
