/**
 * 108 賓果砲台：純邏輯（不碰 DOM）。
 * 兩隊共用一張 5×5 賓果盤。點格子發射砲彈佔領：同一人 0.6 秒冷卻；對方佔的格子要打兩下。
 * 連成一條線（橫、直、斜）該隊 +3，線上的格子鎖定。時間到比「線數×3 + 佔格數」。
 */
import * as teamsUtil from '@/sdk/teams'
import type { Team } from '@/sdk/teams'

export const SIZE = 5
export const CELLS = SIZE * SIZE
export const COOLDOWN_MS = 600
export const LINE_POINTS = 3

export const cellLabel = (cell: number) => `${String.fromCharCode(65 + Math.floor(cell / SIZE))}${(cell % SIZE) + 1}`

/** 全部 12 條線：5 橫、5 直、2 斜 */
export const LINES: number[][] = (() => {
  const out: number[][] = []
  for (let r = 0; r < SIZE; r++) out.push(Array.from({ length: SIZE }, (_, c) => r * SIZE + c))
  for (let c = 0; c < SIZE; c++) out.push(Array.from({ length: SIZE }, (_, r) => r * SIZE + c))
  out.push(Array.from({ length: SIZE }, (_, i) => i * SIZE + i))
  out.push(Array.from({ length: SIZE }, (_, i) => i * SIZE + (SIZE - 1 - i)))
  return out
})()

export interface Cell {
  owner: string | null // teamId
  /** 目前佔下這格的玩家 */
  by: string | null
  /** 對方打了一下、裂開中的隊伍 */
  crackedBy: string | null
  locked: boolean
}

export type ShotResult =
  | { kind: 'ignored' }
  | { kind: 'cooldown' }
  | { kind: 'locked'; cell: number }
  | { kind: 'own'; cell: number }
  | { kind: 'crack'; cell: number; teamId: string }
  | { kind: 'capture'; cell: number; teamId: string; stolen: boolean; lines: number[] }

export class BingoCannonLogic {
  readonly teams: Team[]
  readonly teamOf = new Map<string, string>()
  readonly board: Cell[] = Array.from({ length: CELLS }, () => ({ owner: null, by: null, crackedBy: null, locked: false }))
  /** 已完成的線（LINES 的索引）→ 隊伍 */
  readonly doneLines = new Map<number, string>()
  readonly lines = new Map<string, number>()
  /** 個人：佔下的格數（累計）、參與完成的線數 */
  readonly captured = new Map<string, number>()
  readonly lineJoins = new Map<string, number>()
  readonly handicap: Record<string, number>
  private lastShot = new Map<string, number>()

  constructor(
    ids: string[],
    readonly duration: number,
    random: () => number,
    readonly linePoints = LINE_POINTS,
  ) {
    this.teams = teamsUtil.makeTeams(ids, 2, random)
    this.handicap = teamsUtil.handicap(this.teams)
    this.teams.forEach((t) => {
      this.lines.set(t.id, 0)
      t.members.forEach((id) => this.teamOf.set(id, t.id))
    })
    ids.forEach((id) => {
      this.captured.set(id, 0)
      this.lineJoins.set(id, 0)
    })
  }

  /** atMs：輸入時間（伺服器時鐘 ms），用來算個人冷卻 */
  shoot(id: string, cell: number, atMs: number, now: number): ShotResult {
    const team = this.teamOf.get(id)
    if (!team || !Number.isInteger(cell) || cell < 0 || cell >= CELLS || this.isOver(now)) return { kind: 'ignored' }
    const c = this.board[cell]
    if (c.locked) return { kind: 'locked', cell }
    if (c.owner === team) return { kind: 'own', cell }
    if (atMs - (this.lastShot.get(id) ?? -Infinity) < COOLDOWN_MS) return { kind: 'cooldown' }
    this.lastShot.set(id, atMs)
    if (c.owner !== null && c.crackedBy !== team) {
      c.crackedBy = team
      return { kind: 'crack', cell, teamId: team }
    }
    const stolen = c.owner !== null
    c.owner = team
    c.by = id
    c.crackedBy = null
    this.captured.set(id, (this.captured.get(id) ?? 0) + 1)
    const lines: number[] = []
    LINES.forEach((line, li) => {
      if (this.doneLines.has(li) || !line.includes(cell)) return
      if (!line.every((k) => this.board[k].owner === team)) return
      this.doneLines.set(li, team)
      lines.push(li)
      this.lines.set(team, (this.lines.get(team) ?? 0) + 1)
      const who = new Set<string>()
      line.forEach((k) => {
        this.board[k].locked = true
        this.board[k].crackedBy = null
        if (this.board[k].by) who.add(this.board[k].by!)
      })
      who.forEach((p) => this.lineJoins.set(p, (this.lineJoins.get(p) ?? 0) + 1))
    })
    return { kind: 'capture', cell, teamId: team, stolen, lines }
  }

  cellsOf(teamId: string) {
    return this.board.filter((c) => c.owner === teamId).length
  }

  /** 隊伍原始分數（未補正） */
  rawTeamScore(teamId: string) {
    return (this.lines.get(teamId) ?? 0) * this.linePoints + this.cellsOf(teamId)
  }

  /** 隊伍分數（含人數補正） */
  teamScore(teamId: string) {
    return this.rawTeamScore(teamId) * (this.handicap[teamId] ?? 1)
  }

  contribution(id: string) {
    return (this.captured.get(id) ?? 0) + (this.lineJoins.get(id) ?? 0)
  }

  /** 全部格子都鎖定，再也沒得搶 */
  allLocked() {
    return this.board.every((c) => c.locked)
  }

  isOver(now: number) {
    return now >= this.duration || this.allLocked()
  }

  /**
   * 個人原始分數：把隊伍分數（×100 取整，含補正）依個人貢獻比例分給隊員（最大餘數法），
   * 所以伺服器相加得到的隊伍總分剛好等於隊伍分數，個人占比 = 貢獻占比。
   */
  scores() {
    const out: Record<string, number> = {}
    for (const t of this.teams) {
      const total = Math.round(this.teamScore(t.id) * 100)
      const parts = distribute(
        total,
        t.members.map((m) => this.contribution(m) + 1),
      )
      t.members.forEach((m, i) => (out[m] = parts[i] / 100))
    }
    return out
  }

  details() {
    const out: Record<string, string> = {}
    for (const t of this.teams) {
      for (const m of t.members) {
        out[m] = `${t.name} ${this.rawTeamScore(t.id)} 分｜佔 ${this.captured.get(m) ?? 0} 格、完成 ${this.lineJoins.get(m) ?? 0} 線`
      }
    }
    return out
  }

  teamMap() {
    return teamsUtil.teamMap(this.teams)
  }
}

/** 把整數 total 依權重分配成整數，總和不變（最大餘數法） */
export function distribute(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0)
  if (!weights.length) return []
  if (sum <= 0) return weights.map((_, i) => (i === 0 ? total : 0))
  const raw = weights.map((w) => (total * w) / sum)
  const out = raw.map(Math.floor)
  let left = total - out.reduce((a, b) => a + b, 0)
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1])
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) out[order[k][1]]++
  return out
}
