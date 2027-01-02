/**
 * 098 起重機危機：純規則，不碰 DOM。側視畫面。
 * - 回合切成 min(4, 人數) 段（見 rounds.ts），每段一位主角在上方操作起重機，其餘在下方平台閃避
 * - 主角：搖桿左右移動吊鉤，按 a 放下木箱；木箱 FALL_TIME 秒後落地（落點陰影預告），RELOAD 秒後才能放下一個
 * - 逃跑方：搖桿左右移動（只看 x）；落地瞬間在木箱寬度內的人被砸中，暈 STUN 秒（不能動、暈眩中不會再被算一次）
 * - 不出局，用「被砸次數」計：
 *     逃跑方本段存活秒數 = 可玩秒數 − 被砸次數 × HIT_COST，換成 0～100
 *     主角本段 = 砸中人次 ÷ (逃跑方人數 × HIT_TARGET) × 100（最多 100）
 *   各段相加為原始分數
 */
import { Ledger, hunterScore, planSegments, round1, runnerScore, type Segment } from './rounds'

export const PLAT = { left: 130, right: 1790 }
export const PLAT_TOP = 780
export const PLAT_BOTTOM = 980
export const RAIL_Y = 170
export const RUNNER_R = 30
export const RUNNER_SPEED = 540
export const RUNNER_ACCEL = 3200
export const HOOK_SPEED = 880
export const CRATE_W = 210
export const FALL_TIME = 0.8
export const RELOAD = 1.3
export const STUN = 2
export const HIT_COST = 3
export const HIT_TARGET = 2

export interface Runner {
  id: string
  x: number
  vx: number
  /** 平台上的前後位置（純視覺，避免大家疊在一起） */
  lane: number
  stunUntil: number
  hits: number
}

export interface Crate {
  id: number
  x: number
  dropAt: number
  landAt: number
  landed: boolean
  hit: string[]
}

export interface StepEvents {
  segmentStarted: Segment | null
  playStarted: Segment | null
  segmentClosed: Segment | null
  landed: Crate[]
  hits: string[]
  ended: boolean
}

export class CraneBlameLogic {
  readonly segments: Segment[]
  readonly ledger: Ledger
  private sticks = new Map<string, number>()
  cur = -1
  runners = new Map<string, Runner>()
  hookX = (PLAT.left + PLAT.right) / 2
  hookV = 0
  crates: Crate[] = []
  readyAt = 0
  ended = false
  private playAnnounced = -1
  private seq = 0

  constructor(
    readonly ids: string[],
    readonly duration: number,
    random: () => number,
    readonly hitsPerRunner: number = HIT_TARGET,
  ) {
    this.segments = planSegments(ids, duration, random)
    this.ledger = new Ledger(ids)
  }

  get segment(): Segment | null {
    return this.segments[this.cur] ?? null
  }

  hunterId(): string | null {
    return this.segment?.hunterId ?? null
  }

  phase(now: number): 'waiting' | 'intro' | 'play' | 'closed' | 'done' {
    if (this.ended) return 'done'
    const s = this.segment
    if (!s) return 'waiting'
    if (s.closedAt !== null) return 'closed'
    return now < s.playStart ? 'intro' : 'play'
  }

  canDrop(now: number) {
    return this.phase(now) === 'play' && now >= this.readyAt
  }

  isStunned(id: string, now: number) {
    const r = this.runners.get(id)
    return !!r && now < r.stunUntil
  }

  setStick(id: string, x: number) {
    if (!this.ids.includes(id)) return
    const v = Number.isFinite(x) ? x : 0
    this.sticks.set(id, Math.max(-1, Math.min(1, v)))
  }

  onDisconnected(id: string) {
    this.sticks.delete(id)
  }

  pressAction(id: string, now: number): boolean {
    const s = this.segment
    if (!s || s.hunterId !== id || !this.canDrop(now)) return false
    this.crates.push({ id: ++this.seq, x: this.hookX, dropAt: now, landAt: now + FALL_TIME, landed: false, hit: [] })
    this.readyAt = now + RELOAD
    return true
  }

  private openSegment(s: Segment) {
    this.runners.clear()
    this.crates = []
    this.hookX = (PLAT.left + PLAT.right) / 2
    this.hookV = 0
    this.readyAt = s.playStart
    const runnerIds = this.ids.filter((id) => id !== s.hunterId)
    const n = runnerIds.length
    const span = PLAT.right - PLAT.left - 160
    runnerIds.forEach((id, i) => {
      this.runners.set(id, {
        id,
        x: PLAT.left + 80 + (n === 1 ? span / 2 : (span * i) / (n - 1)),
        vx: 0,
        lane: n === 1 ? 0.5 : (i % 3) / 2,
        stunUntil: -Infinity,
        hits: 0,
      })
    })
  }

  /** 逃跑方本段存活秒數（扣掉被砸的代價） */
  survival(r: Runner, s: Segment) {
    return Math.max(0, s.end - s.playStart - r.hits * HIT_COST)
  }

  private closeSegment(s: Segment, t: number) {
    s.closedAt = t
    const playLen = s.end - s.playStart
    let hits = 0
    this.runners.forEach((r) => {
      hits += r.hits
      const seconds = this.survival(r, s)
      this.ledger.add(r.id, {
        segment: s.index,
        role: 'runner',
        count: r.hits,
        seconds: round1(seconds),
        score: runnerScore(seconds, playLen),
      })
    })
    this.ledger.add(s.hunterId, {
      segment: s.index,
      role: 'hunter',
      count: hits,
      seconds: 0,
      score: hunterScore(hits, this.runners.size * this.hitsPerRunner),
    })
  }

  private segmentIndexAt(now: number) {
    if (now >= this.duration) return this.segments.length
    const i = this.segments.findIndex((s) => now < s.end)
    return i < 0 ? this.segments.length : i
  }

  step(dt: number, now: number): StepEvents {
    const ev: StepEvents = { segmentStarted: null, playStarted: null, segmentClosed: null, landed: [], hits: [], ended: false }
    if (this.ended) return ev
    const want = this.segmentIndexAt(now)
    while (this.cur < want) {
      const prev = this.segment
      if (prev && prev.closedAt === null) {
        this.closeSegment(prev, prev.end)
        ev.segmentClosed = prev
      }
      this.cur++
      const next = this.segment
      if (!next) {
        this.ended = true
        ev.ended = true
        return ev
      }
      this.openSegment(next)
      ev.segmentStarted = next
    }
    const s = this.segment!
    if (this.phase(now) !== 'play') return ev
    if (this.playAnnounced !== s.index) {
      this.playAnnounced = s.index
      ev.playStarted = s
    }

    // 逃跑方左右移動（暈眩時不能動）
    const fr = Math.exp(-8 * dt)
    for (const r of this.runners.values()) {
      const stick = now < r.stunUntil ? 0 : (this.sticks.get(r.id) ?? 0)
      r.vx = (r.vx + stick * RUNNER_ACCEL * dt) * fr
      r.vx = Math.max(-RUNNER_SPEED, Math.min(RUNNER_SPEED, r.vx))
      r.x += r.vx * dt
      if (r.x < PLAT.left + RUNNER_R) {
        r.x = PLAT.left + RUNNER_R
        r.vx = 0
      } else if (r.x > PLAT.right - RUNNER_R) {
        r.x = PLAT.right - RUNNER_R
        r.vx = 0
      }
    }
    // 吊鉤
    const hs = this.sticks.get(s.hunterId) ?? 0
    this.hookV = (this.hookV + hs * 5200 * dt) * Math.exp(-7 * dt)
    this.hookV = Math.max(-HOOK_SPEED, Math.min(HOOK_SPEED, this.hookV))
    this.hookX += this.hookV * dt
    const half = CRATE_W / 2
    if (this.hookX < PLAT.left + half) {
      this.hookX = PLAT.left + half
      this.hookV = 0
    } else if (this.hookX > PLAT.right - half) {
      this.hookX = PLAT.right - half
      this.hookV = 0
    }

    // 木箱落地
    for (const c of this.crates) {
      if (c.landed || now < c.landAt) continue
      c.landed = true
      ev.landed.push(c)
      for (const r of this.runners.values()) {
        if (c.landAt < r.stunUntil) continue
        if (Math.abs(r.x - c.x) < half + RUNNER_R * 0.6) {
          r.hits++
          r.stunUntil = c.landAt + STUN
          r.vx = 0
          c.hit.push(r.id)
          ev.hits.push(r.id)
        }
      }
    }
    // 落地的木箱留 0.8 秒碎掉
    this.crates = this.crates.filter((c) => !c.landed || now - c.landAt < 0.8)
    return ev
  }

  /** 本段主角目前砸中的人次 */
  hunterHits() {
    let n = 0
    this.runners.forEach((r) => (n += r.hits))
    return n
  }

  isOver(now: number) {
    return this.ended || now >= this.duration
  }

  finish() {
    if (!this.ended) this.step(0, this.duration)
  }

  scores() {
    this.finish()
    return this.ledger.scores()
  }

  details(): Record<string, string> {
    this.finish()
    const scores = this.ledger.scores()
    const out: Record<string, string> = {}
    for (const id of this.ids) {
      const parts: string[] = []
      if (this.ledger.wasHunter(id)) parts.push(`砸中 ${this.ledger.hunterCount(id)} 次`)
      parts.push(`被砸 ${this.ledger.runnerCount(id)} 次`)
      parts.push(`${scores[id]} 分`)
      out[id] = parts.join('・')
    }
    return out
  }
}
