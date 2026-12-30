/**
 * 087 默契影子：純規則，不碰畫面。
 * - 每題一個沒有標準答案的偏好題（4 選 1），同隊每個人各自選
 * - 隊伍同步率 = 任兩位隊友選同一個答案的比例（相同的配對數 / 全部配對數），全隊一致 = 100%，沒人重複 = 0%
 *   隨機作答時的期望值與隊伍人數無關，所以 2 對 3、3 對 4 也公平
 * - 隊伍總分 = 可比對各題的平均同步率 × 已出題數 × POINTS_PER_Q
 *   隊友斷線只剩一人時沒有配對，那一題不列入平均，不送分也不扣分
 * - 個人貢獻：自己選到隊內多數（並列也算，且至少 2 人選同一個）的次數；
 *   每人原始分數 = 隊伍總分 × 自己多數次數 / 全隊多數次數總和（全隊加總 = 隊伍總分）
 * - 3 人以下全員同隊挑戰同步率；4 人以上分 2 隊比同步率
 */
import { shuffle } from '@/sdk/random'
import { makeTeams, type Team } from '@/sdk/teams'
import type { SyncQuestion } from './questions'

export const ROUND_SIZE = 6
export const ANSWER_SEC = 7
export const REVEAL_SEC = 2.5
export const POINTS_PER_Q = 10

export function buildTeams(ids: string[], random: () => number): Team[] {
  if (ids.length <= 3) return [{ id: 'red', name: '默契小隊', color: '#ff5ca8', members: ids.slice() }]
  return makeTeams(ids, 2, random)
}

export function pickQuestions(all: SyncQuestion[], random: () => number, n = ROUND_SIZE) {
  return shuffle(all, random).slice(0, n)
}

/** 一隊在一題的結果 */
export interface TeamReveal {
  counts: number[] // 每個選項的人數
  maxCount: number
  size: number
  pairs: number // 隊友配對數；0 代表只剩一人，這題無法比對
  sync: number // 0..1，相同配對 / 全部配對
  majority: string[] // 在多數裡的人
}

/** 純函式：依選擇計算同步率與多數成員 */
export function judge(members: string[], picks: Map<string, number>): TeamReveal {
  const counts = [0, 0, 0, 0]
  members.forEach((m) => {
    const c = picks.get(m)
    if (c !== undefined) counts[c]++
  })
  const maxCount = Math.max(...counts)
  const size = members.length
  const pairsOf = (n: number) => (n * (n - 1)) / 2
  const pairs = pairsOf(size)
  const sync = pairs ? counts.reduce((sum, n) => sum + pairsOf(n), 0) / pairs : 0
  const majority = maxCount >= 2 ? members.filter((m) => picks.has(m) && counts[picks.get(m)!] === maxCount) : []
  return { counts, maxCount, size, pairs, sync, majority }
}

export type Phase = 'idle' | 'question' | 'reveal' | 'done'
export type TickEvent = 'next' | 'reveal' | 'end' | null

export class ShadowSyncLogic {
  readonly teamOf = new Map<string, Team>()
  phase: Phase = 'idle'
  index = -1
  phaseStartedAt = 0
  picks = new Map<string, number>()
  active: Set<string>
  private syncSum = new Map<string, number>()
  private compared = new Map<string, number>()
  majorityCount = new Map<string, number>()
  lastReveal = new Map<string, TeamReveal>()
  history: Map<string, number>[] = []

  constructor(
    readonly ids: string[],
    readonly teams: Team[],
    readonly items: SyncQuestion[],
    readonly duration: number,
  ) {
    teams.forEach((t) => {
      t.members.forEach((m) => this.teamOf.set(m, t))
    })
    ids.forEach((id) => this.majorityCount.set(id, 0))
    this.active = new Set(ids)
  }

  get current(): SyncQuestion | null {
    return this.index >= 0 && this.index < this.items.length ? this.items[this.index] : null
  }

  /** 推進階段；回傳這一刻發生的事件 */
  tick(now: number): TickEvent {
    if (this.phase === 'done') return null
    if (now >= this.duration) {
      if (this.phase === 'question') this.reveal(now)
      this.phase = 'done'
      return 'end'
    }
    if (this.phase === 'idle' || (this.phase === 'reveal' && now - this.phaseStartedAt >= REVEAL_SEC)) {
      if (this.index + 1 >= this.items.length) {
        this.phase = 'done'
        return 'end'
      }
      this.index++
      this.picks = new Map()
      this.phase = 'question'
      this.phaseStartedAt = now
      return 'next'
    }
    if (this.phase === 'question' && (now - this.phaseStartedAt >= ANSWER_SEC || this.allAnswered())) {
      this.reveal(now)
      return 'reveal'
    }
    return null
  }

  private allAnswered() {
    const need = this.ids.filter((id) => this.active.has(id))
    return need.length > 0 && need.every((id) => this.picks.has(id))
  }

  /** 每人每題只能選一次 */
  choose(id: string, option: number): boolean {
    if (this.phase !== 'question' || !this.teamOf.has(id) || this.picks.has(id)) return false
    if (!Number.isInteger(option) || option < 0 || option > 3) return false
    this.picks.set(id, option)
    return true
  }

  private reveal(now: number) {
    this.phase = 'reveal'
    this.phaseStartedAt = now
    this.history.push(new Map(this.picks))
    this.teams.forEach((t) => {
      // 斷線且沒作答的人不算進人數，避免拖累隊友
      const members = t.members.filter((m) => this.active.has(m) || this.picks.has(m))
      const r = judge(members, this.picks)
      this.lastReveal.set(t.id, r)
      if (r.pairs) {
        this.syncSum.set(t.id, (this.syncSum.get(t.id) ?? 0) + r.sync)
        this.compared.set(t.id, (this.compared.get(t.id) ?? 0) + 1)
      }
      r.majority.forEach((m) => this.majorityCount.set(m, (this.majorityCount.get(m) ?? 0) + 1))
    })
  }

  setActive(id: string, on: boolean) {
    if (on) this.active.add(id)
    else this.active.delete(id)
  }

  /** 平均同步率 0..1，只算有隊友可以比對的題目 */
  syncRate(teamId: string): number {
    const n = this.compared.get(teamId) ?? 0
    return n ? (this.syncSum.get(teamId) ?? 0) / n : 0
  }

  /** 隊伍總分；取整數，讓伺服器加總隊員分數時同分不會被小數誤差拆開 */
  teamPoints(teamId: string): number {
    return Math.round(this.syncRate(teamId) * this.history.length * POINTS_PER_Q)
  }

  isOver() {
    return this.phase === 'done'
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.teams.forEach((t) => {
      // 依多數次數分配整數分，用累計取整讓全隊加總剛好等於隊伍總分
      const total = this.teamPoints(t.id)
      const maj = t.members.reduce((s, m) => s + (this.majorityCount.get(m) ?? 0), 0)
      let seen = 0
      t.members.forEach((m) => {
        const before = maj ? Math.round((total * seen) / maj) : 0
        seen += this.majorityCount.get(m) ?? 0
        out[m] = maj ? Math.round((total * seen) / maj) - before : 0
      })
    })
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.teams.forEach((t) => {
      const pct = Math.round(this.syncRate(t.id) * 100)
      t.members.forEach((m) => (out[m] = `${t.name} 同步 ${pct}%・${this.teamPoints(t.id)} 分｜多數 ${this.majorityCount.get(m) ?? 0}/${this.history.length} 次`))
    })
    return out
  }
}

/** 公布時每個選項下方（寬 430）：左邊是人數標籤，右邊依序站同隊的人；單位為 1920×1080 畫面像素，相對選項中心 */
export const REVEAL_LABEL = { left: -215, width: 116 }
export const revealSpot = (k: number) => -68 + k * 85
