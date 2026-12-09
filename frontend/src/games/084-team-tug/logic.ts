/**
 * 084 團隊拔河：純規則，不碰畫面。
 * - 自動分 2 隊；第 1 隊在左（往左拉），第 2 隊在右
 * - 每次搖晃的力量 × 該隊 handicap（人少的隊補正）計入隊伍拉力；
 *   繩子中點位置 = PULL_K × (左隊累計拉力 − 右隊累計拉力)，也就是「每秒力量差」的累積
 * - 中點被拉過某隊的標線（|位置| ≥ WIN_LINE）該隊立即獲勝；時間到則比位置
 * - 原始分數：自己的搖晃力量總和 × 隊伍 handicap，勝隊每人再加 WIN_BONUS × handicap
 *   （兩隊的獎勵總和相同，隊伍總分高低與繩子位置一致）
 */
import type { Team } from '@/sdk/teams'

export const WIN_LINE = 3 // 公尺
export const PULL_K = 0.025 // 每 1 點（補正後）力量差移動的公尺數
export const MIN_GAP_MS = 60 // 同一人兩次搖晃的最短間隔
export const MAX_POWER = 1.5
export const WIN_BONUS = 50
export const RATE_WINDOW_MS = 1000

export class TugLogic {
  readonly left: Team
  readonly right: Team
  readonly hc: Record<string, number>
  power = new Map<string, number>() // 個人力量總和（未補正）
  teamForce = new Map<string, number>() // 隊伍累計拉力（已補正）
  winnerId: string | null = null
  endedAt: number | null = null
  private teamOf = new Map<string, string>()
  private last = new Map<string, number>()
  private recent: { id: string; atMs: number; f: number }[] = []

  constructor(
    teams: Team[],
    handicap: Record<string, number>,
    readonly duration: number,
    readonly winBonus = WIN_BONUS,
  ) {
    this.left = teams[0]
    this.right = teams[1]
    this.hc = handicap
    ;[this.left, this.right].forEach((t) => {
      this.teamForce.set(t.id, 0)
      t.members.forEach((id) => {
        this.teamOf.set(id, t.id)
        this.power.set(id, 0)
      })
    })
  }

  /** 繩子中點位置：正值偏左隊（左隊佔優） */
  get position() {
    return PULL_K * ((this.teamForce.get(this.left.id) ?? 0) - (this.teamForce.get(this.right.id) ?? 0))
  }

  team(id: string) {
    return this.teamOf.get(id)
  }

  /** 一次搖晃。回傳是否算數 */
  shake(id: string, atMs: number, power: number, gameTime: number): boolean {
    const tid = this.teamOf.get(id)
    if (!tid || this.isOver(gameTime)) return false
    if (!Number.isFinite(power) || power <= 0) return false
    if (atMs - (this.last.get(id) ?? -Infinity) < MIN_GAP_MS) return false
    this.last.set(id, atMs)
    const p = Math.min(MAX_POWER, power)
    const f = p * (this.hc[tid] ?? 1)
    this.power.set(id, (this.power.get(id) ?? 0) + p)
    this.teamForce.set(tid, (this.teamForce.get(tid) ?? 0) + f)
    this.recent.push({ id, atMs, f })
    const pos = this.position
    if (pos >= WIN_LINE) this.finish(this.left.id, gameTime)
    else if (pos <= -WIN_LINE) this.finish(this.right.id, gameTime)
    return true
  }

  private finish(tid: string, gameTime: number) {
    this.winnerId = tid
    this.endedAt = gameTime
  }

  /** 最近 1 秒的隊伍拉力（已補正），畫面用 */
  rate(tid: string, nowMs: number): number {
    this.recent = this.recent.filter((r) => nowMs - r.atMs <= RATE_WINDOW_MS)
    return this.recent.reduce((s, r) => s + (this.teamOf.get(r.id) === tid ? r.f : 0), 0)
  }

  /** 斷線的人不再出力：清掉他最近的力量（不影響已累計的位置） */
  dropRecent(id: string) {
    this.recent = this.recent.filter((r) => r.id !== id)
  }

  isOver(gameTime: number) {
    return this.endedAt !== null || gameTime >= this.duration
  }

  /** 時間到時的勝隊（位置相同則平手） */
  winner(): string | null {
    if (this.winnerId) return this.winnerId
    const pos = this.position
    if (Math.abs(pos) < 1e-9) return null
    return pos > 0 ? this.left.id : this.right.id
  }

  scores(): Record<string, number> {
    const w = this.winner()
    const out: Record<string, number> = {}
    ;[this.left, this.right].forEach((t) => {
      const h = this.hc[t.id] ?? 1
      t.members.forEach((id) => {
        const base = (this.power.get(id) ?? 0) * h
        out[id] = Math.round((base + (t.id === w ? this.winBonus * h : 0)) * 1000) / 1000
      })
    })
    return out
  }

  details(): Record<string, string> {
    const w = this.winner()
    const out: Record<string, string> = {}
    ;[this.left, this.right].forEach((t) => {
      t.members.forEach((id) => {
        out[id] = `${t.name}${t.id === w ? ' 🏆' : ''}・力量 ${(this.power.get(id) ?? 0).toFixed(1)}`
      })
    })
    return out
  }
}
