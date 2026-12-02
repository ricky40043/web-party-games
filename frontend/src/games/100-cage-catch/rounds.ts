/**
 * 一對多輪替的分段與計分（純函式，不碰 DOM）。
 * - 回合切成 min(4, 人數) 段，每段用 teams.rotation 選一位主角，其餘是逃跑方
 * - 每段開頭 INTRO 秒是準備時間（大家看清楚自己的角色，不能動）
 * - 每段每人得到 0～100 的「段內表現分」：
 *     主角 = min(100, 本段成果數 ÷ 目標數 × 100)（成果 = 抓到／擊中的人次）
 *     逃跑方 = 本段存活秒數 ÷ 本段可玩秒數 × 100
 * - 原始分數 = 各段表現分相加（每人參加的段數相同，所以可以直接比）
 */
import { teams } from '@/sdk'

export const INTRO = 2
export const MAX_TURNS = 4

export interface Segment {
  index: number
  hunterId: string
  /** 段開始（遊戲秒） */
  start: number
  /** 準備時間結束、開始可動 */
  playStart: number
  /** 段結束 */
  end: number
  /** 實際結束時間（提早抓光會比 end 早）；null = 還在進行 */
  closedAt: number | null
}

export interface SegmentRecord {
  segment: number
  role: 'hunter' | 'runner'
  /** 主角：成果數；逃跑方：被抓／被砸次數 */
  count: number
  /** 逃跑方存活秒數（主角為 0） */
  seconds: number
  /** 0～100 段內表現分 */
  score: number
}

export const round1 = (v: number) => Math.round(v * 10) / 10

export function planSegments(ids: string[], duration: number, random: () => number): Segment[] {
  const hunters = teams.rotation(ids, MAX_TURNS, random)
  const len = duration / hunters.length
  return hunters.map((hunterId, index) => ({
    index,
    hunterId,
    start: index * len,
    playStart: index * len + Math.min(INTRO, len / 3),
    end: (index + 1) * len,
    closedAt: null,
  }))
}

export function hunterScore(count: number, target: number) {
  if (target <= 0) return 0
  return Math.max(0, Math.min(100, (count / target) * 100))
}

export function runnerScore(seconds: number, playLen: number) {
  if (playLen <= 0) return 0
  return Math.max(0, Math.min(100, (seconds / playLen) * 100))
}

/** 每人每段的紀錄與總分 */
export class Ledger {
  records = new Map<string, SegmentRecord[]>()

  constructor(ids: string[]) {
    ids.forEach((id) => this.records.set(id, []))
  }

  add(id: string, rec: SegmentRecord) {
    this.records.get(id)?.push(rec)
  }

  total(id: string) {
    return round1((this.records.get(id) ?? []).reduce((s, r) => s + r.score, 0))
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.records.forEach((_r, id) => (out[id] = this.total(id)))
    return out
  }

  hunterCount(id: string) {
    return (this.records.get(id) ?? []).filter((r) => r.role === 'hunter').reduce((s, r) => s + r.count, 0)
  }

  runnerSeconds(id: string) {
    return round1((this.records.get(id) ?? []).filter((r) => r.role === 'runner').reduce((s, r) => s + r.seconds, 0))
  }

  runnerCount(id: string) {
    return (this.records.get(id) ?? []).filter((r) => r.role === 'runner').reduce((s, r) => s + r.count, 0)
  }

  wasHunter(id: string) {
    return (this.records.get(id) ?? []).some((r) => r.role === 'hunter')
  }
}
