/**
 * 083 團隊划槳：純規則，不碰畫面。
 * - 自動分 2 隊，每隊一條龍舟
 * - 同隊在 SYNC_WINDOW_MS（0.35 秒）內的揮動合成一次「划槳」：
 *   推進 = BASE × (參與人數 / 隊伍人數)²；全隊一起划最快
 * - 多人隊伍只有一個人揮（零散的揮動）效果只有 SOLO_FACTOR（0.2）倍
 * - 人少的隊伍依「參與比例」計算，不需另外補正（1 人隊每一下都算全隊齊划）
 * - 先到 FINISH 的隊伍獲勝並提早結束，時間到則比距離
 * - 原始分數：隊伍成績（距離）依隊內「參與齊划次數」比例分給隊員，
 *   因此伺服器相加後的隊伍總分 = 隊伍距離，個人占比 = 個人貢獻
 */
import type { Team } from '@/sdk/teams'

export const FINISH = 100 // 公尺
export const BASE = 3 // 全隊齊划一次推進的公尺數
export const SYNC_WINDOW_MS = 350
export const SOLO_FACTOR = 0.2
export const MIN_GAP_MS = 250 // 同一人兩次揮動的最短間隔（擋重送與亂按）
/** 視窗關閉前多等一下，讓網路較慢、但發生時間仍在視窗內的揮動趕得上 */
export const LATE_GRACE_MS = 200
/** 比視窗開頭稍早一點的揮動（訊息晚到）也算進同一下 */
export const EARLY_GRACE_MS = 100

export interface Stroke {
  teamId: string
  participants: string[]
  ratio: number
  push: number
  synced: boolean
}

interface Window {
  startMs: number
  members: Set<string>
}

export interface Boat {
  team: Team
  distance: number
  finishedAt: number | null // 遊戲時間（秒）
  strokes: number // 齊划次數
  window: Window | null
}

export class PaddleLogic {
  boats = new Map<string, Boat>()
  syncs = new Map<string, number>() // 個人參與齊划的次數
  swings = new Map<string, number>() // 個人總揮動次數
  private lastSwing = new Map<string, number>()
  private teamOf = new Map<string, string>()
  private ended = false

  constructor(
    readonly teams: Team[],
    readonly duration: number,
    readonly finish: number = FINISH,
  ) {
    teams.forEach((t) => {
      this.boats.set(t.id, { team: t, distance: 0, finishedAt: null, strokes: 0, window: null })
      t.members.forEach((id) => {
        this.teamOf.set(id, t.id)
        this.syncs.set(id, 0)
        this.swings.set(id, 0)
      })
    })
  }

  /** 推進一次划槳的公尺數 */
  static pushFor(participants: number, teamSize: number) {
    if (teamSize <= 0 || participants <= 0) return 0
    const ratio = Math.min(1, participants / teamSize)
    const synced = participants >= 2 || teamSize === 1
    return BASE * ratio * ratio * (synced ? 1 : SOLO_FACTOR)
  }

  /**
   * 一次揮動。atMs：輸入發生的時間（伺服器時鐘）；gameTime：遊戲時間（秒）。
   * 回傳因此結算的划槳（若剛好讓上一個視窗關閉）
   */
  swing(id: string, atMs: number, gameTime: number): Stroke[] {
    const tid = this.teamOf.get(id)
    if (!tid || this.isOver(gameTime)) return []
    if (atMs - (this.lastSwing.get(id) ?? -Infinity) < MIN_GAP_MS) return []
    this.lastSwing.set(id, atMs)
    this.swings.set(id, (this.swings.get(id) ?? 0) + 1)
    const boat = this.boats.get(tid)!
    const out: Stroke[] = []
    const w = boat.window
    if (w && atMs >= w.startMs - EARLY_GRACE_MS && atMs <= w.startMs + SYNC_WINDOW_MS) {
      w.members.add(id)
    } else {
      if (w) {
        const s = this.close(boat, gameTime)
        if (s) out.push(s)
      }
      boat.window = { startMs: atMs, members: new Set([id]) }
    }
    // 全隊都到齊了就不用再等
    if (boat.window && boat.window.members.size >= boat.team.members.length) {
      const s = this.close(boat, gameTime)
      if (s) out.push(s)
    }
    return out
  }

  /** 每格呼叫：nowMs（伺服器時鐘）超過視窗＋寬限就結算 */
  flush(nowMs: number, gameTime: number): Stroke[] {
    const out: Stroke[] = []
    this.boats.forEach((b) => {
      if (b.window && nowMs > b.window.startMs + SYNC_WINDOW_MS + LATE_GRACE_MS) {
        const s = this.close(b, gameTime)
        if (s) out.push(s)
      }
    })
    return out
  }

  private close(boat: Boat, gameTime: number): Stroke | null {
    const w = boat.window
    boat.window = null
    if (!w || boat.finishedAt !== null || this.ended) return null
    const n = boat.team.members.length
    const k = w.members.size
    const synced = k >= 2 || n === 1
    const push = PaddleLogic.pushFor(k, n)
    boat.distance += push
    if (synced) {
      boat.strokes += 1
      w.members.forEach((id) => this.syncs.set(id, (this.syncs.get(id) ?? 0) + 1))
    }
    if (boat.distance >= this.finish) {
      boat.finishedAt = gameTime
      this.ended = true
    }
    return { teamId: boat.team.id, participants: [...w.members], ratio: Math.min(1, k / n), push, synced }
  }

  winner(): string | null {
    const list = [...this.boats.values()].sort((a, b) => b.distance - a.distance)
    if (list.length < 2 || list[0].distance === list[1].distance) return null
    return list[0].team.id
  }

  isOver(gameTime: number) {
    return this.ended || gameTime >= this.duration
  }

  /** 隊伍成績依隊內參與齊划次數的比例分給隊員 */
  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.boats.forEach((b) => {
      const value = Math.round(b.distance * 100) / 100
      const ids = b.team.members
      const total = ids.reduce((s, id) => s + (this.syncs.get(id) ?? 0), 0)
      ids.forEach((id) => {
        const share = total > 0 ? (this.syncs.get(id) ?? 0) / total : 1 / ids.length
        out[id] = Math.round(value * share * 1000) / 1000
      })
    })
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.boats.forEach((b) => {
      b.team.members.forEach((id) => {
        out[id] = `${b.team.name} ${Math.min(this.finish, b.distance).toFixed(1)} m・齊划 ${this.syncs.get(id) ?? 0} 次`
      })
    })
    return out
  }
}
