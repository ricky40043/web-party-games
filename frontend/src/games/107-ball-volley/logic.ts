/**
 * 107 排球對打：純邏輯（不碰 DOM），側視簡化物理，時間單位是遊戲秒。
 * 兩隊左右對打，每位隊員負責己方場地的一段（依人數切分）。球的落點落在誰的區域就由誰接：
 * 球落地前 WINDOW 秒內揮動就擊回，力道決定飛多遠；太早揮會揮空，漏接對方得分。先到 7 分或時間到。
 */
import * as teamsUtil from '@/sdk/teams'
import type { Team } from '@/sdk/teams'

export const LEFT = 160
export const RIGHT = 1760
export const NET = 960
export const HALF = NET - LEFT
export const GROUND = 930
export const HIT_Y = 720
export const APEX = 430
export const NET_TOP = 610
export const WIN_POINTS = 7
/** 擊球窗：落地前幾秒內揮動算接到 */
export const WINDOW = 0.6
/** 落地判定多等一下，讓網路慢一點的揮動也能用 inputTime 算進來 */
export const GRACE = 0.15
export const SERVE_DELAY = 1.6
export const POINT_SCALE = 10

export interface Ball {
  fromX: number
  fromY: number
  landX: number
  t0: number
  T: number
  /** 接球方 0=左、1=右 */
  side: number
  receiver: string | null
  hitter: string | null
  whiffed: Set<string>
  windowNotified: boolean
}

export type SwingResult =
  | { kind: 'ignored' }
  | { kind: 'not-yours' }
  | { kind: 'early' }
  | { kind: 'late' }
  | { kind: 'hit'; ball: Ball; power: number }

export type TickEvent =
  | { kind: 'serve'; ball: Ball }
  | { kind: 'window'; ball: Ball }
  | { kind: 'point'; side: number; missedBy: string | null; over: boolean }

export class BallVolleyLogic {
  readonly teams: Team[]
  readonly sideOf = new Map<string, number>()
  readonly points = [0, 0]
  readonly hits = new Map<string, number>()
  readonly connected = new Set<string>()
  phase: 'wait' | 'flight' | 'over' = 'wait'
  ball: Ball | null = null
  nextServeAt = 0
  serverSide: number
  rally = 0
  /** 最近一次落地位置（畫面用） */
  lastLand: { x: number; at: number; side: number } | null = null

  constructor(
    ids: string[],
    readonly duration: number,
    private random: () => number,
    readonly winPoints = WIN_POINTS,
  ) {
    this.teams = teamsUtil.makeTeams(ids, 2, random)
    this.teams.forEach((t, i) => t.members.forEach((id) => this.sideOf.set(id, i)))
    ids.forEach((id) => {
      this.hits.set(id, 0)
      this.connected.add(id)
    })
    this.serverSide = random() < 0.5 ? 0 : 1
  }

  begin(now: number) {
    this.nextServeAt = now + 1
  }

  /** 該側目前負責防守的隊員（斷線的人讓出區域；全隊都斷線就照原名單） */
  defenders(side: number) {
    const m = this.teams[side].members
    const on = m.filter((id) => this.connected.has(id))
    return on.length ? on : m
  }

  /** 每位防守隊員的區域 [x0, x1] 與中心 */
  zones(side: number) {
    const d = this.defenders(side)
    const a = side === 0 ? LEFT : NET
    const w = HALF / d.length
    return d.map((id, i) => ({ id, x0: a + i * w, x1: a + (i + 1) * w, cx: a + (i + 0.5) * w }))
  }

  receiverAt(side: number, x: number) {
    const z = this.zones(side)
    const hit = z.find((s) => x >= s.x0 && x < s.x1) ?? (x < z[0].x0 ? z[0] : z[z.length - 1])
    return hit?.id ?? null
  }

  /** 力道 0..1 → 過網後飛多遠 */
  static distance(power: number) {
    const p = Math.max(0, Math.min(1, power))
    return 70 + p * (HALF - 150)
  }

  private launch(toSide: number, power: number, fromX: number, fromY: number, now: number, hitter: string | null): Ball {
    const jitter = (this.random() - 0.5) * 60
    const d = Math.max(50, Math.min(HALF - 30, BallVolleyLogic.distance(power) + jitter))
    const landX = toSide === 1 ? NET + d : NET - d
    const T = Math.max(0.95, 1.5 - this.rally * 0.04) + 0.2 * Math.max(0, Math.min(1, power))
    this.ball = { fromX, fromY, landX, t0: now, T, side: toSide, receiver: this.receiverAt(toSide, landX), hitter, whiffed: new Set(), windowNotified: false }
    this.phase = 'flight'
    return this.ball
  }

  landTime() {
    return this.ball ? this.ball.t0 + this.ball.T : Infinity
  }

  ballPos(t: number) {
    const b = this.ball
    if (!b) return null
    const u = Math.max(0, Math.min(1, (t - b.t0) / b.T))
    return { x: b.fromX + (b.landX - b.fromX) * u, y: b.fromY + (GROUND - 20 - b.fromY) * u - APEX * 4 * u * (1 - u), u }
  }

  inWindow(t: number) {
    const land = this.landTime()
    return t >= land - WINDOW && t <= land
  }

  /** t：揮動發生的遊戲時間（由 inputTime 換算），now：現在的遊戲時間 */
  swing(id: string, t: number, power: number, now: number): SwingResult {
    if (this.phase !== 'flight' || !this.ball || this.isOver(now) || !this.sideOf.has(id)) return { kind: 'ignored' }
    const b = this.ball
    if (id !== b.receiver) return { kind: 'not-yours' }
    if (b.whiffed.has(id)) return { kind: 'ignored' }
    const land = this.landTime()
    if (t < land - WINDOW) {
      b.whiffed.add(id)
      return { kind: 'early' }
    }
    if (t > land) return { kind: 'late' }
    const pos = this.ballPos(t)!
    this.hits.set(id, (this.hits.get(id) ?? 0) + 1)
    this.rally++
    const nb = this.launch(1 - b.side, power, pos.x, Math.min(pos.y, HIT_Y), now, id)
    return { kind: 'hit', ball: nb, power }
  }

  tick(now: number): TickEvent | null {
    if (this.phase === 'over') return null
    if (now >= this.duration) {
      this.phase = 'over'
      return null
    }
    if (this.phase === 'wait') {
      if (now < this.nextServeAt) return null
      this.rally = 0
      const s = this.serverSide
      const fromX = s === 0 ? LEFT + 40 : RIGHT - 40
      const ball = this.launch(1 - s, 0.25 + this.random() * 0.65, fromX, HIT_Y, now, null)
      return { kind: 'serve', ball }
    }
    const b = this.ball!
    if (!b.windowNotified && now >= this.landTime() - WINDOW) {
      b.windowNotified = true
      return { kind: 'window', ball: b }
    }
    if (now >= this.landTime() + GRACE) {
      const scorer = 1 - b.side
      this.points[scorer]++
      this.lastLand = { x: b.landX, at: now, side: b.side }
      const missedBy = b.receiver
      this.ball = null
      if (this.points[scorer] >= this.winPoints) {
        this.phase = 'over'
        return { kind: 'point', side: scorer, missedBy, over: true }
      }
      this.phase = 'wait'
      this.serverSide = scorer
      this.nextServeAt = now + SERVE_DELAY
      return { kind: 'point', side: scorer, missedBy, over: false }
    }
    return null
  }

  disconnect(id: string) {
    this.connected.delete(id)
  }

  reconnect(id: string) {
    if (this.sideOf.has(id)) this.connected.add(id)
  }

  isOver(now: number) {
    return this.phase === 'over' || now >= this.duration
  }

  /** 0 / 1 獲勝隊；平手 null */
  winner(): number | null {
    if (this.points[0] === this.points[1]) return null
    return this.points[0] > this.points[1] ? 0 : 1
  }

  /**
   * 個人原始分數：隊伍得分 × 10 依「成功擊球次數 + 1」的比例分給隊員（整數、總和不變），
   * 伺服器相加得到的隊伍總分 = 得分 × 10，隊內占比反映擊球貢獻。
   */
  scores() {
    const out: Record<string, number> = {}
    this.teams.forEach((t, i) => {
      const parts = distribute(
        this.points[i] * POINT_SCALE,
        t.members.map((m) => (this.hits.get(m) ?? 0) + 1),
      )
      t.members.forEach((m, k) => (out[m] = parts[k]))
    })
    return out
  }

  details() {
    const out: Record<string, string> = {}
    this.teams.forEach((t, i) =>
      t.members.forEach((m) => (out[m] = `${t.name} ${this.points[i]} 分｜擊球 ${this.hits.get(m) ?? 0} 次`)),
    )
    return out
  }

  teamMap() {
    return teamsUtil.teamMap(this.teams)
  }
}

/** 把整數 total 依權重分配成整數，總和不變（最大餘數法） */
export function distribute(total: number, weights: number[]): number[] {
  if (!weights.length) return []
  const sum = weights.reduce((a, b) => a + b, 0)
  if (sum <= 0) return weights.map((_, i) => (i === 0 ? total : 0))
  const raw = weights.map((w) => (total * w) / sum)
  const out = raw.map(Math.floor)
  let left = total - out.reduce((a, b) => a + b, 0)
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1])
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) out[order[k][1]]++
  return out
}
