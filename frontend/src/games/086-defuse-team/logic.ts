/**
 * 086 拆彈小組：純規則，不碰畫面。
 * - 每顆炸彈有 4 條不同顏色的線（左到右的順序）與一個兩位數序號
 * - 規則手冊有 6 條規則：3 條「條件成立」的「不要剪 X 線」（分別排除 3 條錯的線，缺一不可），
 *   3 條「條件不成立」的干擾規則；綜合全部規則只剩唯一一條線可以剪
 * - 規則拆給隊員（每人手機只看到自己的那幾條）；任何隊員按「剪 X 線」即作答
 * - 剪對：進下一顆；剪錯：全隊鎖住 PENALTY_SEC 秒
 * - 2 人時兩人同隊挑戰時間；3 人以上分 2 隊，兩隊拆同一組炸彈
 * - 隊伍分數 = 每顆 2 分（剪對的人 1 分＋被用上的線索持有人平分 1 分）＋ 速度獎勵（最後一次拆除越早越多，< 1 分，全隊平分）
 */
import { shuffle } from '@/sdk/random'
import { makeTeams, type Team } from '@/sdk/teams'

export const BOMB_COUNT = 3
export const PENALTY_SEC = 5
export const NECESSARY = 3
export const DISTRACTORS = 3

export type WireId = 0 | 1 | 2 | 3
export const WIRES: { name: string; color: string; emoji: string }[] = [
  { name: '紅', color: '#ff4d6d', emoji: '🔴' },
  { name: '藍', color: '#3a86ff', emoji: '🔵' },
  { name: '綠', color: '#2ec27e', emoji: '🟢' },
  { name: '黃', color: '#ffd23f', emoji: '🟡' },
]
const ALL_WIRES: WireId[] = [0, 1, 2, 3]

export interface Bomb {
  /** order[位置] = 線的顏色（位置 0 = 最左邊） */
  order: WireId[]
  serial: number
}

export type Cond =
  | { k: 'left'; a: WireId; b: WireId } // a 在 b 左邊（不一定相鄰）
  | { k: 'pos'; a: WireId; p: number } // a 是從左數第 p+1 條
  | { k: 'edge'; a: WireId } // a 在最左或最右
  | { k: 'middle'; a: WireId } // a 在中間兩條
  | { k: 'adj'; a: WireId; b: WireId } // a 和 b 相鄰
  | { k: 'odd' }
  | { k: 'even' }
  | { k: 'big' } // 序號 ≥ 50
  | { k: 'small' } // 序號 < 50

export interface Rule {
  act: 'cut' | 'avoid'
  wire: WireId
  cond: Cond
  /** 條件成立且排除了一條錯的線＝解題必要的線索 */
  necessary: boolean
}

export interface Puzzle {
  bomb: Bomb
  answer: WireId
  rules: Rule[]
}

const posOf = (b: Bomb, w: WireId) => b.order.indexOf(w)

export function evalCond(c: Cond, b: Bomb): boolean {
  switch (c.k) {
    case 'left':
      return posOf(b, c.a) < posOf(b, c.b)
    case 'pos':
      return posOf(b, c.a) === c.p
    case 'edge':
      return posOf(b, c.a) === 0 || posOf(b, c.a) === 3
    case 'middle':
      return posOf(b, c.a) === 1 || posOf(b, c.a) === 2
    case 'adj':
      return Math.abs(posOf(b, c.a) - posOf(b, c.b)) === 1
    case 'odd':
      return b.serial % 2 === 1
    case 'even':
      return b.serial % 2 === 0
    case 'big':
      return b.serial >= 50
    case 'small':
      return b.serial < 50
  }
}

const wn = (w: WireId) => `${WIRES[w].name}線`

export function condText(c: Cond): string {
  switch (c.k) {
    case 'left':
      return `${wn(c.a)}在${wn(c.b)}左邊`
    case 'pos':
      return `${wn(c.a)}是從左數第 ${c.p + 1} 條`
    case 'edge':
      return `${wn(c.a)}在最左或最右邊`
    case 'middle':
      return `${wn(c.a)}在中間兩條之一`
    case 'adj':
      return `${wn(c.a)}和${wn(c.b)}相鄰`
    case 'odd':
      return '序號是奇數'
    case 'even':
      return '序號是偶數'
    case 'big':
      return '序號大於或等於 50'
    case 'small':
      return '序號小於 50'
  }
}

export function ruleText(r: Rule): string {
  return `${condText(r.cond)}時，${r.act === 'cut' ? '剪' : '不要剪'}${wn(r.wire)}`
}

/** 依全部規則，回傳仍可以剪的線（題目正確時恰好 1 條） */
export function solve(bomb: Bomb, rules: Rule[]): WireId[] {
  return ALL_WIRES.filter((w) =>
    rules.every((r) => {
      if (!evalCond(r.cond, bomb)) return true
      return r.act === 'avoid' ? r.wire !== w : r.wire === w
    }),
  )
}

function randomCond(random: () => number, about?: WireId): Cond {
  const ri = (n: number) => Math.floor(random() * n)
  const a = about ?? (ri(4) as WireId)
  const other = () => {
    let b = ri(4) as WireId
    while (b === a) b = ri(4) as WireId
    return b
  }
  const kind = ri(9)
  switch (kind) {
    case 0:
    case 1:
      return { k: 'left', a, b: other() }
    case 2:
      return { k: 'pos', a, p: ri(4) }
    case 3:
      return { k: 'edge', a }
    case 4:
      return { k: 'middle', a }
    case 5:
      return { k: 'adj', a, b: other() }
    case 6:
      return random() < 0.5 ? { k: 'odd' } : { k: 'even' }
    default:
      return random() < 0.5 ? { k: 'big' } : { k: 'small' }
  }
}

/** 產生一顆有唯一解的炸彈與規則手冊 */
export function makePuzzle(random: () => number): Puzzle {
  for (;;) {
    const bomb: Bomb = { order: shuffle(ALL_WIRES, random), serial: 10 + Math.floor(random() * 90) }
    const answer = ALL_WIRES[Math.floor(random() * 4)]
    const rules: Rule[] = []
    const texts = new Set<string>()
    const add = (r: Rule) => {
      const t = ruleText(r)
      if (texts.has(t)) return false
      texts.add(t)
      rules.push(r)
      return true
    }
    // 必要線索：每條錯的線各一條「條件成立 → 不要剪」
    for (const w of ALL_WIRES) {
      if (w === answer) continue
      for (let tries = 0; tries < 200; tries++) {
        // 一半機率讓條件跟這條線自己有關，比較好讀
        const cond = randomCond(random, random() < 0.5 ? w : undefined)
        if (evalCond(cond, bomb) && add({ act: 'avoid', wire: w, cond, necessary: true })) break
      }
    }
    // 干擾線索：條件不成立，什麼也不排除
    for (let i = 0, tries = 0; i < DISTRACTORS && tries < 500; tries++) {
      const cond = randomCond(random)
      if (evalCond(cond, bomb)) continue
      const act = random() < 0.5 ? 'cut' : 'avoid'
      if (add({ act, wire: ALL_WIRES[Math.floor(random() * 4)], cond, necessary: false })) i++
    }
    if (rules.filter((r) => r.necessary).length !== NECESSARY || rules.length !== NECESSARY + DISTRACTORS) continue
    const sol = solve(bomb, rules)
    if (sol.length !== 1 || sol[0] !== answer) continue
    return { bomb, answer, rules: shuffle(rules, random) }
  }
}

/**
 * 把規則分給隊員：必要線索先輪流發（讓盡量多人握有關鍵），干擾線索再補給拿得最少的人。
 * 回傳 memberId → 規則索引陣列。
 */
export function distribute(rules: Rule[], members: string[], random: () => number): Map<string, number[]> {
  const out = new Map<string, number[]>(members.map((m) => [m, []]))
  if (!members.length) return out
  const order = shuffle(members, random)
  const nec = rules.map((r, i) => (r.necessary ? i : -1)).filter((i) => i >= 0)
  const dis = rules.map((r, i) => (r.necessary ? -1 : i)).filter((i) => i >= 0)
  nec.forEach((ri, k) => out.get(order[k % order.length])!.push(ri))
  dis.forEach((ri) => {
    let best = order[0]
    order.forEach((m) => {
      if (out.get(m)!.length < out.get(best)!.length) best = m
    })
    out.get(best)!.push(ri)
  })
  out.forEach((v) => v.sort((a, b) => a - b))
  return out
}

/** 2 人同隊；3 人以上平均分 2 隊 */
export function buildTeams(ids: string[], random: () => number): Team[] {
  if (ids.length <= 2) return [{ id: 'red', name: '拆彈小組', color: '#ff4d6d', members: ids.slice() }]
  return makeTeams(ids, 2, random)
}

export interface TeamState {
  team: Team
  bomb: number // 目前第幾顆（0 起算）
  defused: number
  lockedUntil: number
  wrongCuts: WireId[] // 這顆已經剪錯的線
  wrongTotal: number
  lastDefuseAt: number | null
  finishedAt: number | null
  active: Set<string>
  /** 這顆炸彈的線索分配 */
  clues: Map<string, number[]>
}

export type CutResult = 'ignored' | 'locked' | 'wrong' | 'correct'

export class DefuseLogic {
  readonly teams: TeamState[]
  readonly teamOf = new Map<string, TeamState>()
  readonly contrib = new Map<string, number>()
  readonly correctCuts = new Map<string, number>()

  constructor(
    readonly ids: string[],
    readonly puzzles: Puzzle[],
    readonly duration: number,
    private random: () => number,
    teamList?: Team[],
  ) {
    const tl = teamList ?? buildTeams(ids, random)
    this.teams = tl.map((team) => ({
      team,
      bomb: 0,
      defused: 0,
      lockedUntil: -Infinity,
      wrongCuts: [],
      wrongTotal: 0,
      lastDefuseAt: null,
      finishedAt: null,
      active: new Set(team.members),
      clues: new Map(),
    }))
    this.teams.forEach((t) => {
      t.team.members.forEach((m) => this.teamOf.set(m, t))
      this.deal(t)
    })
    ids.forEach((id) => {
      this.contrib.set(id, 0)
      this.correctCuts.set(id, 0)
    })
  }

  puzzleOf(t: TeamState): Puzzle | null {
    return t.finishedAt === null && t.bomb < this.puzzles.length ? this.puzzles[t.bomb] : null
  }

  private deal(t: TeamState) {
    const p = this.puzzleOf(t)
    const members = t.team.members.filter((m) => t.active.has(m))
    t.clues = p ? distribute(p.rules, members.length ? members : t.team.members, this.random) : new Map()
  }

  /** 玩家手上目前的線索文字 */
  cluesFor(id: string): string[] {
    const t = this.teamOf.get(id)
    const p = t && this.puzzleOf(t)
    if (!t || !p) return []
    return (t.clues.get(id) ?? []).map((i) => ruleText(p.rules[i]))
  }

  cut(id: string, wire: number, t: number): CutResult {
    const team = this.teamOf.get(id)
    if (!team || this.isOver(t) || !Number.isInteger(wire) || wire < 0 || wire > 3) return 'ignored'
    const p = this.puzzleOf(team)
    if (!p) return 'ignored'
    if (t < team.lockedUntil) return 'locked'
    const w = wire as WireId
    if (team.wrongCuts.includes(w)) return 'ignored'
    if (w !== p.answer) {
      team.wrongCuts.push(w)
      team.wrongTotal++
      team.lockedUntil = t + PENALTY_SEC
      return 'wrong'
    }
    // 剪對：剪的人 +1，握有必要線索的隊員平分 1
    this.contrib.set(id, (this.contrib.get(id) ?? 0) + 1)
    this.correctCuts.set(id, (this.correctCuts.get(id) ?? 0) + 1)
    const holders = [...team.clues.entries()].filter(([, idx]) => idx.some((i) => p.rules[i].necessary)).map(([m]) => m)
    holders.forEach((m) => this.contrib.set(m, (this.contrib.get(m) ?? 0) + 1 / holders.length))
    team.defused++
    team.lastDefuseAt = t
    team.bomb++
    team.wrongCuts = []
    team.lockedUntil = -Infinity
    if (team.bomb >= this.puzzles.length) team.finishedAt = t
    this.deal(team)
    return 'correct'
  }

  /** 玩家斷線：線索重新發給同隊還在線上的人。回傳受影響的隊伍 */
  setActive(id: string, on: boolean): TeamState | null {
    const t = this.teamOf.get(id)
    if (!t) return null
    if (on) t.active.add(id)
    else t.active.delete(id)
    this.deal(t)
    return t
  }

  isOver(t: number) {
    return t >= this.duration || this.teams.every((x) => x.finishedAt !== null)
  }

  /** 速度獎勵（0～1）：最後一次拆除越早越多 */
  speedBonus(t: TeamState) {
    if (t.lastDefuseAt === null) return 0
    return Math.max(0, (this.duration - t.lastDefuseAt) / this.duration) * 0.99
  }

  teamScore(t: TeamState) {
    return t.defused * 2 + this.speedBonus(t)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.ids.forEach((id) => {
      const t = this.teamOf.get(id)
      const share = t ? this.speedBonus(t) / Math.max(1, t.team.members.length) : 0
      out[id] = Math.round(((this.contrib.get(id) ?? 0) + share) * 1000) / 1000
    })
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.ids.forEach((id) => {
      const t = this.teamOf.get(id)
      if (!t) return
      const time = t.finishedAt !== null ? `｜${t.finishedAt.toFixed(1)} 秒` : ''
      out[id] = `${t.team.name} 拆 ${t.defused} 顆${time}｜剪對 ${this.correctCuts.get(id) ?? 0}`
    })
    return out
  }
}
