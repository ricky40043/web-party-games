/**
 * 096 拱門平衡：純邏輯（不碰 DOM）。
 *
 * 側視的一座長橋，左右兩端由可升降的拱柱撐著。每段一位「橋主」用左右傾斜控制整座橋的傾角，
 * 其他人（逃跑方）站在橋上，用左右傾斜走動；橋一斜就會往低的那端滑，滑出橋端就掉下去（本段出局）。
 *
 * 計分（每段都換成 0～100 的同一尺度，最後相加做個人排名）：
 *  - 橋主：100 × 本段掉下的人數 ÷ 本段逃跑方人數
 *  - 逃跑方：100 × 本段存活秒數 ÷ 本段可玩秒數
 * 每個人每一段不是橋主就是逃跑方，所以大家累計的段數一樣，總分可以直接比。
 */
import { rotation } from '@/sdk/teams'

/** 橋的半長（px，畫面座標）：位置 s 超過 ±HALF 就掉下 */
export const HALF = 720
/** 每段開頭的準備秒數（橋維持水平、不會掉） */
export const PREP = 2
/** 最多幾段（每段一位橋主） */
export const MAX_TURNS = 4
/** 滑動用的重力（px/s²），乘上 sin(傾角) */
export const GRAVITY = 1900
/** 走動的最大加速度（px/s²）：比最大傾角時的下滑力稍大，全力反推可以撐住 */
export const WALK_ACCEL = 1150
export const DAMPING = 2.4
export const MAX_SPEED = 680
/** 傾角上限：每段開始 12°，到段末增加到 30° */
export const START_MAX_DEG = 12
export const END_MAX_DEG = 30
/** 橋轉動的最大角速度（rad/s），讓逃跑方來得及反應 */
export const TURN_RATE = 0.85
/** 玩家在橋上的半寬（px），互相會推擠 */
export const BODY = 30

export interface Walker {
  id: string
  s: number
  v: number
  alive: boolean
  /** 掉下時的本段可玩秒數 */
  fellAt: number | null
  /** 掉下的那一刻在哪一端（-1 左、1 右）與位置，畫掉落動畫用 */
  fellSide: number
}

export interface Tally {
  leadPts: number
  escPts: number
  knocked: number
  survived: number
  leadTurns: number
}

export type ArchEvent =
  | { type: 'fall'; id: string; side: number }
  | { type: 'segmentEnd'; index: number; lead: string; fallen: number }
  | { type: 'segmentStart'; index: number; lead: string }
  | { type: 'go'; index: number }

export class ArchRivalLogic {
  readonly order: string[]
  readonly turns: number
  readonly segLen: number
  readonly activeLen: number
  segIndex = 0
  segStart = 0
  angle = 0
  walkers: Walker[] = []
  over = false
  readonly tally = new Map<string, Tally>()
  private sticks = new Map<string, number>()
  private wentLive = false

  constructor(
    readonly ids: string[],
    readonly duration: number,
    random: () => number,
    readonly maxTurns = MAX_TURNS,
  ) {
    this.turns = Math.max(1, Math.min(ids.length, this.maxTurns))
    this.order = rotation(ids, this.turns, random)
    this.segLen = duration / this.turns
    this.activeLen = Math.max(1, this.segLen - PREP)
    ids.forEach((id) => this.tally.set(id, { leadPts: 0, escPts: 0, knocked: 0, survived: 0, leadTurns: 0 }))
    this.startSegment(0)
  }

  get lead(): string {
    return this.order[Math.min(this.segIndex, this.order.length - 1)]
  }

  /** 傾斜輸入：只用左右（x，-1..1）。橋主控制橋，逃跑方控制走動 */
  setTilt(id: string, x: number) {
    if (!this.tally.has(id)) return
    const v = Number(x)
    this.sticks.set(id, Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0)
  }

  release(id: string) {
    this.sticks.delete(id)
  }

  stick(id: string) {
    return this.sticks.get(id) ?? 0
  }

  /** 本段目前的傾角上限（rad） */
  maxAngle(now: number) {
    const t = this.activeTime(now)
    const prog = Math.max(0, Math.min(1, t / this.activeLen))
    return ((START_MAX_DEG + (END_MAX_DEG - START_MAX_DEG) * prog) * Math.PI) / 180
  }

  /** 本段已進行的可玩秒數（準備期為負） */
  activeTime(now: number) {
    return now - this.segStart - PREP
  }

  inPrep(now: number) {
    return this.activeTime(now) < 0
  }

  private startSegment(now: number) {
    this.segStart = now
    this.angle = 0
    this.wentLive = false
    const others = this.ids.filter((id) => id !== this.lead)
    const n = others.length
    // 逃跑方平均站在橋中段（±HALF/2 之間）
    this.walkers = others.map((id, i) => ({
      id,
      s: n === 1 ? 0 : -HALF * 0.5 + (HALF * i) / (n - 1),
      v: 0,
      alive: true,
      fellAt: null,
      fellSide: 0,
    }))
  }

  private finishSegment(now: number, events: ArchEvent[]) {
    const lead = this.lead
    const esc = this.walkers.length
    let fallen = 0
    for (const w of this.walkers) {
      const t = this.tally.get(w.id)!
      const surv = w.alive ? this.activeLen : Math.max(0, Math.min(this.activeLen, w.fellAt ?? 0))
      t.escPts += (100 * surv) / this.activeLen
      t.survived += surv
      if (!w.alive) fallen++
    }
    const lt = this.tally.get(lead)!
    lt.leadPts += esc > 0 ? (100 * fallen) / esc : 0
    lt.knocked += fallen
    lt.leadTurns++
    events.push({ type: 'segmentEnd', index: this.segIndex, lead, fallen })
    this.segIndex++
    if (this.segIndex >= this.turns) {
      this.over = true
      return
    }
    this.startSegment(now)
    events.push({ type: 'segmentStart', index: this.segIndex, lead: this.lead })
  }

  step(dt: number, now: number): ArchEvent[] {
    const events: ArchEvent[] = []
    if (this.over) return events
    if (now >= this.duration || now >= this.segStart + this.segLen) {
      this.finishSegment(now, events)
      if (this.over || now >= this.duration) {
        this.over = true
        return events
      }
    }
    const t = this.activeTime(now)
    if (t < 0) {
      // 準備期：橋慢慢回到水平，可以走動但不會掉
      this.angle *= Math.exp(-6 * dt)
      for (const w of this.walkers) {
        w.v += this.stick(w.id) * WALK_ACCEL * dt
        w.v *= Math.exp(-DAMPING * 2 * dt)
        w.s = Math.max(-HALF + BODY, Math.min(HALF - BODY, w.s + w.v * dt))
      }
      this.collide()
      return events
    }
    if (!this.wentLive) {
      this.wentLive = true
      events.push({ type: 'go', index: this.segIndex })
    }
    // 橋主決定目標傾角，橋以有限角速度轉過去
    const target = this.stick(this.lead) * this.maxAngle(now)
    const diff = target - this.angle
    const maxStep = TURN_RATE * dt
    this.angle += Math.max(-maxStep, Math.min(maxStep, diff))

    const slide = GRAVITY * Math.sin(this.angle)
    for (const w of this.walkers) {
      if (!w.alive) continue
      w.v += (slide + this.stick(w.id) * WALK_ACCEL) * dt
      w.v *= Math.exp(-DAMPING * dt)
      w.v = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, w.v))
      w.s += w.v * dt
    }
    this.collide()
    for (const w of this.walkers) {
      if (w.alive && Math.abs(w.s) > HALF) {
        w.alive = false
        w.fellAt = Math.min(this.activeLen, t)
        w.fellSide = Math.sign(w.s)
        events.push({ type: 'fall', id: w.id, side: w.fellSide })
      }
    }
    if (this.walkers.length > 0 && this.walkers.every((w) => !w.alive)) {
      this.finishSegment(now, events)
    }
    return events
  }

  /** 一維推擠：靠太近就分開，並交換速度（同質量彈性碰撞的近似） */
  private collide() {
    const alive = this.walkers.filter((w) => w.alive).sort((a, b) => a.s - b.s)
    for (let i = 0; i + 1 < alive.length; i++) {
      const a = alive[i]
      const b = alive[i + 1]
      const gap = b.s - a.s
      if (gap < BODY * 2) {
        const push = (BODY * 2 - gap) / 2
        a.s -= push
        b.s += push
        if (a.v > b.v) {
          const tmp = a.v
          a.v = b.v * 0.9
          b.v = tmp * 0.9
        }
      }
    }
  }

  /** 時間到或所有段都結束 */
  isOver(now: number) {
    if (!this.over && now >= this.duration) {
      this.finishSegment(now, [])
      this.over = true
    }
    return this.over
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.tally.forEach((t, id) => (out[id] = Math.round((t.leadPts + t.escPts) * 10) / 10))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.tally.forEach((t, id) => {
      const lead = t.leadTurns > 0 ? `當橋主甩下 ${t.knocked} 人．` : ''
      out[id] = `${lead}撐了 ${t.survived.toFixed(1)} 秒・${Math.round((t.leadPts + t.escPts) * 10) / 10} 分`
    })
    return out
  }

  /** 逃跑方在橋上的位置 → 畫面座標（橋中心 cx,cy） */
  static toScreen(s: number, angle: number, cx: number, cy: number) {
    return { x: cx + Math.cos(angle) * s, y: cy + Math.sin(angle) * s }
  }
}
