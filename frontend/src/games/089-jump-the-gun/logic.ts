/**
 * 089 搶先起跑：純規則，不碰畫面。時間一律用伺服器時鐘毫秒。
 * - 2 隊賽跑。每輪先「準備」，隨機 1～3 秒後起跑燈亮綠（中間偶爾閃黃燈假動作）
 * - 綠燈後 WINDOW_MS（0.6 秒）內按下算準時；全隊（在線的）每個人都準時 → 該隊衝刺 1 段
 * - 綠燈前按（偷跑）→ 該隊這一輪退 1 段（最少退到起點），這輪也不能衝刺
 * - 先跑完 FINISH 段的隊伍獲勝並提早結束，時間到比段數
 * - 個人貢獻 = 準時次數 − 偷跑次數；
 *   原始分數 = 隊伍成績（(段數 + 1) × 10）依隊內貢獻比例分給隊員，
 *   因此伺服器相加的隊伍總分 = 隊伍成績，隊內占比 = 個人貢獻
 */
import type { Team } from '@/sdk/teams'

export const FINISH = 6
export const WINDOW_MS = 600
export const MIN_DELAY_MS = 1000
export const MAX_DELAY_MS = 3000
export const FAKE_CHANCE = 0.35
export const FAKE_MS = 400

export type PressKind = 'ignored' | 'false-start' | 'on-time' | 'late'

export interface RoundPlan {
  readyAtMs: number
  greenAtMs: number
  fakeAtMs: number | null // 黃燈假動作開始的時間
}

/** 依亂數排一輪：綠燈在準備後 1～3 秒；假動作的黃燈一定在綠燈前至少 0.4 秒熄滅 */
export function planRound(readyAtMs: number, random: () => number): RoundPlan {
  const delay = MIN_DELAY_MS + Math.floor(random() * (MAX_DELAY_MS - MIN_DELAY_MS + 1))
  let fakeAtMs: number | null = null
  const room = delay - FAKE_MS - 400 - 300 // 準備後至少 0.3 秒才閃
  if (random() < FAKE_CHANCE && room > 0) fakeAtMs = readyAtMs + 300 + Math.floor(random() * room)
  return { readyAtMs, greenAtMs: readyAtMs + delay, fakeAtMs }
}

export interface TeamRound {
  fouled: boolean
  onTime: Set<string>
}

export interface RoundOutcome {
  teamId: string
  result: 'dash' | 'back' | 'miss'
  position: number
}

export class JumpGunLogic {
  position = new Map<string, number>()
  onTime = new Map<string, number>()
  falseStarts = new Map<string, number>()
  round: RoundPlan | null = null
  roundNo = 0
  current = new Map<string, TeamRound>()
  finishedTeams: string[] = []
  private teamOf = new Map<string, string>()
  private inactive = new Set<string>()
  private fouledPlayers = new Set<string>()

  constructor(
    readonly teams: Team[],
    readonly duration: number,
    readonly finish = FINISH,
  ) {
    teams.forEach((t) => {
      this.position.set(t.id, 0)
      t.members.forEach((id) => {
        this.teamOf.set(id, t.id)
        this.onTime.set(id, 0)
        this.falseStarts.set(id, 0)
      })
    })
  }

  team(id: string) {
    return this.teamOf.get(id)
  }

  /** 斷線的人不列入「全員」要求；重連再加回 */
  setActive(id: string, active: boolean) {
    if (active) this.inactive.delete(id)
    else this.inactive.add(id)
  }

  beginRound(plan: RoundPlan) {
    this.round = plan
    this.roundNo += 1
    this.current = new Map(this.teams.map((t) => [t.id, { fouled: false, onTime: new Set<string>() }]))
    this.fouledPlayers.clear()
  }

  /** 暫停等狀況：這一輪作廢，不結算 */
  cancelRound() {
    this.round = null
  }

  press(id: string, atMs: number): PressKind {
    const tid = this.teamOf.get(id)
    const r = this.round
    if (!tid || !r || this.finishedTeams.length) return 'ignored'
    if (atMs < r.readyAtMs) return 'ignored'
    const tr = this.current.get(tid)!
    if (atMs < r.greenAtMs) {
      if (this.fouledPlayers.has(id)) return 'ignored'
      this.fouledPlayers.add(id)
      this.falseStarts.set(id, (this.falseStarts.get(id) ?? 0) + 1)
      tr.fouled = true
      return 'false-start'
    }
    if (atMs > r.greenAtMs + WINDOW_MS) return 'late'
    if (tr.onTime.has(id)) return 'ignored'
    tr.onTime.add(id)
    this.onTime.set(id, (this.onTime.get(id) ?? 0) + 1)
    return 'on-time'
  }

  /** 綠燈視窗過後結算這一輪 */
  resolveRound(): RoundOutcome[] {
    if (!this.round) return []
    this.round = null
    const out: RoundOutcome[] = []
    this.teams.forEach((t) => {
      const tr = this.current.get(t.id)!
      let pos = this.position.get(t.id) ?? 0
      let result: RoundOutcome['result']
      const need = t.members.filter((id) => !this.inactive.has(id))
      if (tr.fouled) {
        pos = Math.max(0, pos - 1)
        result = 'back'
      } else if (need.length > 0 && need.every((id) => tr.onTime.has(id))) {
        pos += 1
        result = 'dash'
      } else result = 'miss'
      this.position.set(t.id, pos)
      if (pos >= this.finish) this.finishedTeams.push(t.id)
      out.push({ teamId: t.id, result, position: pos })
    })
    return out
  }

  isOver(gameTime: number) {
    return this.finishedTeams.length > 0 || gameTime >= this.duration
  }

  winner(): string | null {
    const list = this.teams.map((t) => ({ id: t.id, pos: this.position.get(t.id) ?? 0 })).sort((a, b) => b.pos - a.pos)
    if (list.length < 2 || list[0].pos === list[1].pos) return null
    return list[0].id
  }

  contribution(id: string) {
    return (this.onTime.get(id) ?? 0) - (this.falseStarts.get(id) ?? 0)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.teams.forEach((t) => {
      const value = ((this.position.get(t.id) ?? 0) + 1) * 10
      const c = t.members.map((id) => this.contribution(id))
      const min = Math.min(...c)
      const w = c.map((v) => v - min + 1) // 都轉成正的權重，貢獻越多占比越大
      const sum = w.reduce((a, b) => a + b, 0)
      t.members.forEach((id, i) => (out[id] = Math.round(((value * w[i]) / sum) * 1000) / 1000))
    })
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.teams.forEach((t) => {
      t.members.forEach((id) => {
        out[id] = `${t.name} ${this.position.get(t.id)}/${this.finish} 段・準時 ${this.onTime.get(id)}・偷跑 ${this.falseStarts.get(id)}`
      })
    })
    return out
  }
}
