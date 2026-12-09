/**
 * 109 三連冠挑戰：純規則，不碰畫面。
 * 一款遊戲內連續三個小關（各 STAGE_SEC 秒），關與關之間顯示該關排名 RANK_SEC 秒：
 *  ① 反應關：圓圈由灰變色的瞬間，按下同色按鈕（越快分越高；變色前就按 = 偷跑扣分）
 *  ② 記憶關：記住 4 個符號的順序，蓋牌後依序按出來（每對一個 +1，全對再加速度獎勵）
 *  ③ 估算關：畫面上一堆點，選最接近的數量（答對 + 速度獎勵）
 * 每關依該關得分排名給 10/7/5/3/2/1（第 6 名之後都是 1；該關 0 分以下不給），三關加總為原始分數。
 *
 * 時間一律用「遊戲時間（秒）」；按鍵時間由主畫面用 ctx.inputTime 換算回遊戲時間後傳入（抵消網路延遲）。
 */

export const STAGE_SEC = 35
export const RANK_SEC = 3
export const STAGE_COUNT = 3
export const TOTAL_SEC = STAGE_COUNT * (STAGE_SEC + RANK_SEC) // 114
export const AWARDS = [10, 7, 5, 3, 2, 1]

export type StageKind = 'reaction' | 'memory' | 'estimate'
export const STAGES: StageKind[] = ['reaction', 'memory', 'estimate']
export const STAGE_NAME: Record<StageKind, string> = { reaction: '反應關', memory: '記憶關', estimate: '估算關' }

export interface Btn {
  id: string
  label: string
  color?: string
}

export type Rnd = () => number

export const stageStart = (i: number) => i * (STAGE_SEC + RANK_SEC)

/** 依分數排名給獎勵分：同分同名次（名次 = 1 + 分數嚴格比自己高的人數）；分數 ≤ 0 不給 */
export function rankAwards(points: Map<string, number>, awardPercent = 100): Map<string, number> {
  const out = new Map<string, number>()
  const vals = [...points.values()]
  points.forEach((p, id) => {
    const rank = 1 + vals.filter((v) => v > p).length
    out.set(id, p > 0 ? Math.round(AWARDS[Math.min(rank - 1, AWARDS.length - 1)] * awardPercent / 100) : 0)
  })
  return out
}

/** 名次（同分同名次），給畫面用 */
export function ranks(points: Map<string, number>): Map<string, number> {
  const vals = [...points.values()]
  const out = new Map<string, number>()
  points.forEach((p, id) => out.set(id, 1 + vals.filter((v) => v > p).length))
  return out
}

/** 按鍵結果（給主畫面做音效與手機提示） */
export interface PressResult {
  kind: 'ignored' | 'good' | 'bad' | 'progress'
  points: number
  text: string
}

const IGNORED: PressResult = { kind: 'ignored', points: 0, text: '' }

export interface Stage {
  readonly kind: StageKind
  readonly points: Map<string, number>
  /** t：本關開始後的秒數。回傳 true 表示手機按鈕／鎖定狀態要更新 */
  tick(t: number): boolean
  press(id: string, btn: string, t: number): PressResult
  buttons(): Btn[]
  /** 這個人目前能不能按 */
  canPress(id: string): boolean
  /** 給手機的提示 */
  prompt(id: string): string
}

// ---------------- ① 反應關 ----------------

export const COLORS = [
  { id: 'red', label: '紅', hex: '#ff4d6d' },
  { id: 'blue', label: '藍', hex: '#3a86ff' },
  { id: 'green', label: '綠', hex: '#2ec27e' },
  { id: 'yellow', label: '黃', hex: '#ffc300' },
] as const
export const WAIT_MIN = 1.0
export const WAIT_MAX = 2.4
export const GO_WINDOW = 1.8
export const REACT_RESULT_SEC = 0.9
export const REACT_PENALTY = -2

/** 反應時間換分數：300ms 約 8 分、1 秒約 3 分，最少 1 分 */
export function reactionPoints(rtSec: number) {
  return Math.max(1, Math.round(10 - (Math.max(0, rtSec) * 1000) / 140))
}

export interface ReactAnswer {
  ok: boolean
  points: number
  rt: number | null
  falseStart: boolean
}

export class ReactionStage implements Stage {
  readonly kind = 'reaction' as const
  readonly points = new Map<string, number>()
  phase: 'wait' | 'go' | 'result' = 'wait'
  phaseAt = 0
  waitDur = 0
  color: string = COLORS[0].id
  trial = 0
  answers = new Map<string, ReactAnswer>()

  constructor(
    readonly ids: string[],
    private rnd: Rnd,
  ) {
    ids.forEach((id) => this.points.set(id, 0))
    this.newTrial(0)
  }

  private newTrial(t: number) {
    this.trial++
    this.phase = 'wait'
    this.phaseAt = t
    this.waitDur = WAIT_MIN + this.rnd() * (WAIT_MAX - WAIT_MIN)
    this.answers.clear()
  }

  tick(t: number): boolean {
    let changed = false
    for (let guard = 0; guard < 8; guard++) {
      if (this.phase === 'wait' && t >= this.phaseAt + this.waitDur) {
        const choices = COLORS.filter((c) => c.id !== this.color)
        this.color = choices[Math.floor(this.rnd() * choices.length)].id
        this.phase = 'go'
        this.phaseAt = this.phaseAt + this.waitDur
        changed = true
      } else if (this.phase === 'go' && (t >= this.phaseAt + GO_WINDOW || this.allAnswered())) {
        this.phase = 'result'
        this.phaseAt = Math.min(t, this.phaseAt + GO_WINDOW)
        changed = true
      } else if (this.phase === 'result' && t >= this.phaseAt + REACT_RESULT_SEC) {
        this.newTrial(this.phaseAt + REACT_RESULT_SEC)
        changed = true
      } else break
    }
    return changed
  }

  allAnswered() {
    return this.ids.every((id) => this.answers.has(id))
  }

  press(id: string, btn: string, t: number): PressResult {
    if (!this.points.has(id) || this.answers.has(id)) return IGNORED
    if (!COLORS.some((c) => c.id === btn)) return IGNORED
    if (this.phase === 'result') return IGNORED
    // 變色前就按（以按下的時間判斷，網路延遲不吃虧）
    if (this.phase === 'wait' || t < this.phaseAt) {
      this.answers.set(id, { ok: false, points: REACT_PENALTY, rt: null, falseStart: true })
      this.add(id, REACT_PENALTY)
      return { kind: 'bad', points: REACT_PENALTY, text: `偷跑！${REACT_PENALTY}` }
    }
    const rt = t - this.phaseAt
    if (btn !== this.color) {
      this.answers.set(id, { ok: false, points: REACT_PENALTY, rt, falseStart: false })
      this.add(id, REACT_PENALTY)
      return { kind: 'bad', points: REACT_PENALTY, text: `按錯顏色 ${REACT_PENALTY}` }
    }
    const pts = reactionPoints(rt)
    this.answers.set(id, { ok: true, points: pts, rt, falseStart: false })
    this.add(id, pts)
    return { kind: 'good', points: pts, text: `${Math.round(rt * 1000)}ms +${pts}` }
  }

  private add(id: string, v: number) {
    this.points.set(id, (this.points.get(id) ?? 0) + v)
  }

  buttons(): Btn[] {
    return COLORS.map((c) => ({ id: c.id, label: c.label, color: c.hex }))
  }

  canPress(id: string) {
    return this.phase !== 'result' && !this.answers.has(id)
  }

  prompt(id: string) {
    const a = this.answers.get(id)
    if (a) return a.falseStart ? '偷跑了！等下一輪' : a.ok ? `好快！+${a.points}` : '按錯顏色了'
    return this.phase === 'go' ? '快按這個顏色！' : '等圓圈變色再按！'
  }
}

// ---------------- ② 記憶關 ----------------

export const SYMBOLS = ['🍎', '⭐', '🐟', '🌙', '🔔', '🍀'] as const
export const SEQ_LEN = 4
export const SHOW_SEC = 3
export const INPUT_SEC = 7
export const MEM_RESULT_SEC = 1.2
export const MEM_ROUND_SEC = SHOW_SEC + INPUT_SEC + MEM_RESULT_SEC

export interface MemProgress {
  step: number
  failed: boolean
  doneAt: number | null // 完成時距離輸入開始的秒數
  points: number
}

/** 全對的速度獎勵：基本 4 分 + 剩餘秒數（四捨五入） */
export function memoryBonus(elapsed: number) {
  return 4 + Math.max(0, Math.round(INPUT_SEC - elapsed))
}

export class MemoryStage implements Stage {
  readonly kind = 'memory' as const
  readonly points = new Map<string, number>()
  phase: 'show' | 'input' | 'result' = 'show'
  phaseAt = 0
  round = 0
  seq: number[] = []
  progress = new Map<string, MemProgress>()

  constructor(
    readonly ids: string[],
    private rnd: Rnd,
  ) {
    ids.forEach((id) => this.points.set(id, 0))
    this.newRound(0)
  }

  private newRound(t: number) {
    this.round++
    this.phase = 'show'
    this.phaseAt = t
    const pool = SYMBOLS.map((_, i) => i)
    this.seq = []
    for (let k = 0; k < SEQ_LEN; k++) {
      const j = Math.floor(this.rnd() * pool.length)
      this.seq.push(pool.splice(j, 1)[0])
    }
    this.progress.clear()
    this.ids.forEach((id) => this.progress.set(id, { step: 0, failed: false, doneAt: null, points: 0 }))
  }

  allFinished() {
    return [...this.progress.values()].every((p) => p.failed || p.doneAt !== null)
  }

  tick(t: number): boolean {
    let changed = false
    for (let guard = 0; guard < 8; guard++) {
      if (this.phase === 'show' && t >= this.phaseAt + SHOW_SEC) {
        this.phase = 'input'
        this.phaseAt += SHOW_SEC
        changed = true
      } else if (this.phase === 'input' && (t >= this.phaseAt + INPUT_SEC || this.allFinished())) {
        this.phase = 'result'
        this.phaseAt = Math.min(t, this.phaseAt + INPUT_SEC)
        changed = true
      } else if (this.phase === 'result' && t >= this.phaseAt + MEM_RESULT_SEC) {
        this.newRound(this.phaseAt + MEM_RESULT_SEC)
        changed = true
      } else break
    }
    return changed
  }

  press(id: string, btn: string, t: number): PressResult {
    const p = this.progress.get(id)
    if (!p || this.phase !== 'input' || p.failed || p.doneAt !== null) return IGNORED
    const idx = Number(btn.replace(/^s/, ''))
    if (!btn.startsWith('s') || !Number.isInteger(idx) || idx < 0 || idx >= SYMBOLS.length) return IGNORED
    if (idx !== this.seq[p.step]) {
      p.failed = true
      return { kind: 'bad', points: 0, text: `第 ${p.step + 1} 個按錯了` }
    }
    p.step++
    let gain = 1
    if (p.step >= SEQ_LEN) {
      const elapsed = Math.max(0, t - this.phaseAt)
      p.doneAt = elapsed
      gain += memoryBonus(elapsed)
    }
    p.points += gain
    this.points.set(id, (this.points.get(id) ?? 0) + gain)
    if (p.doneAt !== null) return { kind: 'good', points: gain, text: `全對！本輪 +${p.points}` }
    return { kind: 'progress', points: gain, text: `${p.step} / ${SEQ_LEN}` }
  }

  buttons(): Btn[] {
    return SYMBOLS.map((s, i) => ({ id: `s${i}`, label: s }))
  }

  canPress(id: string) {
    const p = this.progress.get(id)
    return this.phase === 'input' && !!p && !p.failed && p.doneAt === null
  }

  prompt(id: string) {
    const p = this.progress.get(id)
    if (this.phase === 'show') return '看大螢幕，記住 4 個符號的順序！'
    if (!p) return ''
    if (p.failed) return `按錯了！本輪 +${p.points}`
    if (p.doneAt !== null) return `全對！本輪 +${p.points}`
    if (this.phase === 'input') return `依序按出第 ${p.step + 1} 個符號`
    return '下一輪準備…'
  }
}

// ---------------- ③ 估算關 ----------------

export const ASK_SEC = 7
export const DOTS_SEC = 3.5
export const EST_RESULT_SEC = 1.3
export const EST_ROUND_SEC = ASK_SEC + EST_RESULT_SEC
export const COUNT_MIN = 15
export const COUNT_MAX = 70

export function estimatePoints(rtSec: number) {
  return 5 + Math.max(0, Math.round(6 - Math.max(0, rtSec)))
}

/** 產生 4 個選項：正確數量 + 3 個差距夠大的干擾值（由小到大） */
export function makeOptions(n: number, rnd: Rnd): number[] {
  const factors = [0.45, 0.65, 0.8, 1.25, 1.45, 1.75]
  const opts = new Set<number>([n])
  const order = factors.slice().sort(() => rnd() - 0.5)
  for (const f of order) {
    if (opts.size >= 4) break
    const v = Math.max(3, Math.round(n * f))
    if ([...opts].every((o) => Math.abs(o - v) >= Math.max(4, Math.round(n * 0.12)))) opts.add(v)
  }
  // 保險：真的湊不滿就往上加
  let extra = n + 10
  while (opts.size < 4) {
    if ([...opts].every((o) => Math.abs(o - extra) >= 4)) opts.add(extra)
    extra += 7
  }
  return [...opts].sort((a, b) => a - b)
}

/** 在 0..1 正規化範圍內撒 n 個點（盡量不重疊） */
export function scatterDots(n: number, rnd: Rnd): { x: number; y: number; r: number }[] {
  const dots: { x: number; y: number; r: number }[] = []
  const minD = 0.055
  for (let i = 0; i < n; i++) {
    let best = { x: rnd(), y: rnd() }
    for (let k = 0; k < 30; k++) {
      const c = { x: 0.04 + rnd() * 0.92, y: 0.06 + rnd() * 0.88 }
      best = c
      if (dots.every((d) => Math.hypot(d.x - c.x, (d.y - c.y) * 0.6) >= minD)) break
    }
    dots.push({ ...best, r: 0.7 + rnd() * 0.6 })
  }
  return dots
}

export class EstimateStage implements Stage {
  readonly kind = 'estimate' as const
  readonly points = new Map<string, number>()
  phase: 'ask' | 'result' = 'ask'
  phaseAt = 0
  round = 0
  count = 0
  options: number[] = []
  dots: { x: number; y: number; r: number }[] = []
  answers = new Map<string, { choice: number; ok: boolean; points: number }>()

  constructor(
    readonly ids: string[],
    private rnd: Rnd,
  ) {
    ids.forEach((id) => this.points.set(id, 0))
    this.newRound(0)
  }

  private newRound(t: number) {
    this.round++
    this.phase = 'ask'
    this.phaseAt = t
    this.count = COUNT_MIN + Math.floor(this.rnd() * (COUNT_MAX - COUNT_MIN + 1))
    this.options = makeOptions(this.count, this.rnd)
    this.dots = scatterDots(this.count, this.rnd)
    this.answers.clear()
  }

  /** 最接近正確數量的選項 index */
  get correctIndex() {
    let best = 0
    this.options.forEach((o, i) => {
      if (Math.abs(o - this.count) < Math.abs(this.options[best] - this.count)) best = i
    })
    return best
  }

  dotsVisible(t: number) {
    return this.phase === 'ask' && t < this.phaseAt + DOTS_SEC
  }

  tick(t: number): boolean {
    let changed = false
    for (let guard = 0; guard < 8; guard++) {
      if (this.phase === 'ask' && (t >= this.phaseAt + ASK_SEC || this.ids.every((id) => this.answers.has(id)))) {
        this.phase = 'result'
        this.phaseAt = Math.min(t, this.phaseAt + ASK_SEC)
        changed = true
      } else if (this.phase === 'result' && t >= this.phaseAt + EST_RESULT_SEC) {
        this.newRound(this.phaseAt + EST_RESULT_SEC)
        changed = true
      } else break
    }
    return changed
  }

  press(id: string, btn: string, t: number): PressResult {
    if (!this.points.has(id) || this.phase !== 'ask' || this.answers.has(id)) return IGNORED
    const m = /^o(\d)$/.exec(btn)
    if (!m) return IGNORED
    const idx = Number(m[1])
    if (idx >= this.options.length) return IGNORED
    const ok = idx === this.correctIndex
    const pts = ok ? estimatePoints(t - this.phaseAt) : 0
    this.answers.set(id, { choice: idx, ok, points: pts })
    this.points.set(id, (this.points.get(id) ?? 0) + pts)
    return ok ? { kind: 'good', points: pts, text: `答對！+${pts}` } : { kind: 'bad', points: 0, text: '差了一點…' }
  }

  buttons(): Btn[] {
    const hex = ['#ff8c1a', '#3a86ff', '#9b5de5', '#2ec27e']
    return this.options.map((o, i) => ({ id: `o${i}`, label: `${o}`, color: hex[i] }))
  }

  canPress(id: string) {
    return this.phase === 'ask' && !this.answers.has(id)
  }

  prompt(id: string) {
    const a = this.answers.get(id)
    if (this.phase === 'result') return a?.ok ? `答對！+${a.points}` : `正確是 ${this.count} 個`
    if (a) return '已作答，等其他人'
    return '畫面上大約有幾個點？'
  }
}

// ---------------- 整場流程 ----------------

export function makeStage(kind: StageKind, ids: string[], rnd: Rnd): Stage {
  if (kind === 'reaction') return new ReactionStage(ids, rnd)
  if (kind === 'memory') return new MemoryStage(ids, rnd)
  return new EstimateStage(ids, rnd)
}

export type FlowEvent =
  | { type: 'stageStart'; index: number }
  | { type: 'stageEnd'; index: number; awards: Map<string, number> }
  | { type: 'stageChanged' }
  | { type: 'done' }

export class TripleLogic {
  phase: 'idle' | 'stage' | 'rank' | 'done' = 'idle'
  index = -1
  stage: Stage | null = null
  readonly totals = new Map<string, number>()
  readonly stagePoints: Map<string, number>[] = []
  readonly stageAwards: Map<string, number>[] = []

  constructor(
    readonly ids: string[],
    readonly duration: number,
    private rnd: Rnd,
    readonly awardPercent = 100,
  ) {
    ids.forEach((id) => this.totals.set(id, 0))
  }

  /** 推進流程（now：遊戲時間秒），回傳發生的事件 */
  update(now: number): FlowEvent[] {
    const ev: FlowEvent[] = []
    for (let guard = 0; guard < 12 && this.phase !== 'done'; guard++) {
      if (now >= Math.min(this.duration, TOTAL_SEC)) {
        if (this.phase === 'stage') this.closeStage(ev)
        this.phase = 'done'
        ev.push({ type: 'done' })
        break
      }
      if (this.phase === 'idle') {
        this.openStage(0, ev)
        continue
      }
      const start = stageStart(this.index)
      if (this.phase === 'stage') {
        if (now >= start + STAGE_SEC) {
          this.closeStage(ev)
          continue
        }
        if (this.stage!.tick(now - start)) ev.push({ type: 'stageChanged' })
        break
      }
      if (this.phase === 'rank' && now >= start + STAGE_SEC + RANK_SEC) {
        if (this.index + 1 < STAGE_COUNT) this.openStage(this.index + 1, ev)
        else {
          this.phase = 'done'
          ev.push({ type: 'done' })
        }
        continue
      }
      break
    }
    return ev
  }

  private openStage(i: number, ev: FlowEvent[]) {
    this.index = i
    this.phase = 'stage'
    this.stage = makeStage(STAGES[i], this.ids, this.rnd)
    ev.push({ type: 'stageStart', index: i })
  }

  private closeStage(ev: FlowEvent[]) {
    const s = this.stage!
    const awards = rankAwards(s.points, this.awardPercent)
    this.stagePoints[this.index] = new Map(s.points)
    this.stageAwards[this.index] = awards
    awards.forEach((a, id) => this.totals.set(id, (this.totals.get(id) ?? 0) + a))
    this.phase = 'rank'
    ev.push({ type: 'stageEnd', index: this.index, awards })
  }

  /** atSec：按下的遊戲時間（已扣網路延遲） */
  press(id: string, btn: string, atSec: number): PressResult {
    if (this.phase !== 'stage' || !this.stage) return IGNORED
    return this.stage.press(id, btn, atSec - stageStart(this.index))
  }

  get over() {
    return this.phase === 'done'
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.totals.forEach((v, id) => (out[id] = v))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    const mark = ['①', '②', '③']
    this.ids.forEach((id) => {
      out[id] = this.stageAwards.map((a, i) => `${mark[i]}${a.get(id) ?? 0}`).join(' ') || '0 分'
    })
    return out
  }
}
