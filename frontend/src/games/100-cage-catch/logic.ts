/**
 * 100 吊籠捕手：純規則，不碰 DOM。
 * - 回合切成 min(4, 人數) 段（見 rounds.ts），每段一位主角操作吊籠的落點準心，其餘逃跑
 * - 主角按 a：吊籠鎖定在當下準心位置，DROP_TIME 秒後落地（落點陰影由大縮到吊籠大小）
 * - 落地瞬間中心在籠內的逃跑方被抓出局（移到場邊）；吊籠收回需要 RETRACT_TIME 秒才能再放
 * - 逃跑方全被抓光，這一段提早結束
 * - 計分：主角 = 抓到人數 ÷ 逃跑方人數 × 100；逃跑方 = 存活秒數 ÷ 可玩秒數 × 100；各段相加
 */
import { physics } from '@/sdk'
import { Ledger, hunterScore, planSegments, round1, runnerScore, type Segment } from './rounds'

export const ARENA = { left: 70, top: 120, right: 1590, bottom: 1040 }
export const ARENA_CX = (ARENA.left + ARENA.right) / 2
export const ARENA_CY = (ARENA.top + ARENA.bottom) / 2
export const RUNNER_R = 30
export const RUNNER_SPEED = 400
export const AIM_SPEED = 680
export const CAGE_R = 135
export const SHADOW_START_R = 330
export const DROP_TIME = 1.2
export const RETRACT_TIME = 2

export interface Runner extends physics.Body {
  id: string
  caughtAt: number | null
}

export interface Cage {
  x: number
  y: number
  dropAt: number
  landAt: number
  /** 收回完成、可以再放的時間 */
  readyAt: number
  landed: boolean
  caught: string[]
}

export interface StepEvents {
  segmentStarted: Segment | null
  playStarted: Segment | null
  segmentClosed: Segment | null
  landed: Cage | null
  caught: string[]
  ended: boolean
}

export class CageCatchLogic {
  readonly segments: Segment[]
  readonly ledger: Ledger
  readonly sticks = new physics.StickState()
  cur = -1
  runners = new Map<string, Runner>()
  bench: string[] = []
  aim: physics.Body = { x: ARENA_CX, y: ARENA_CY, vx: 0, vy: 0, r: 20 }
  cage: Cage | null = null
  ended = false
  private playAnnounced = -1

  constructor(
    readonly ids: string[],
    readonly duration: number,
    random: () => number,
    readonly runnerSpeed = RUNNER_SPEED,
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

  /** 落點陰影目前半徑（落下中由大縮小；沒有吊籠時為 0） */
  shadowRadius(now: number) {
    const c = this.cage
    if (!c || c.landed || now < c.dropAt) return 0
    const k = Math.min(1, (now - c.dropAt) / DROP_TIME)
    return SHADOW_START_R + (CAGE_R - SHADOW_START_R) * k
  }

  canDrop(now: number) {
    return this.phase(now) === 'play' && (!this.cage || now >= this.cage.readyAt)
  }

  setStick(id: string, x: number, y: number) {
    if (!this.ids.includes(id)) return
    this.sticks.set(id, Number.isFinite(x) ? x : 0, Number.isFinite(y) ? y : 0)
  }

  onDisconnected(id: string) {
    this.sticks.clear(id)
  }

  /** 主角按 a：在準心位置放下吊籠 */
  pressAction(id: string, now: number): boolean {
    const s = this.segment
    if (!s || s.hunterId !== id || !this.canDrop(now)) return false
    this.cage = {
      x: this.aim.x,
      y: this.aim.y,
      dropAt: now,
      landAt: now + DROP_TIME,
      readyAt: now + DROP_TIME + RETRACT_TIME,
      landed: false,
      caught: [],
    }
    return true
  }

  aliveRunners(): Runner[] {
    return [...this.runners.values()].filter((r) => r.caughtAt === null)
  }

  private openSegment(s: Segment) {
    this.runners.clear()
    this.bench = []
    this.cage = null
    this.aim = { x: ARENA_CX, y: ARENA_CY, vx: 0, vy: 0, r: 20 }
    const runnerIds = this.ids.filter((id) => id !== s.hunterId)
    const pts = physics.spawnRing(runnerIds.length, ARENA_CX, ARENA_CY, 340, -Math.PI / 2 + 0.3)
    runnerIds.forEach((id, i) => {
      this.runners.set(id, { id, x: pts[i].x, y: pts[i].y, vx: 0, vy: 0, r: RUNNER_R, caughtAt: null })
    })
  }

  private closeSegment(s: Segment, t: number) {
    s.closedAt = t
    const playLen = s.end - s.playStart
    let caught = 0
    this.runners.forEach((r) => {
      if (r.caughtAt !== null) caught++
      const seconds = Math.max(0, (r.caughtAt ?? t) - s.playStart)
      this.ledger.add(r.id, {
        segment: s.index,
        role: 'runner',
        count: r.caughtAt !== null ? 1 : 0,
        seconds: round1(seconds),
        score: runnerScore(seconds, playLen),
      })
    })
    this.ledger.add(s.hunterId, {
      segment: s.index,
      role: 'hunter',
      count: caught,
      seconds: 0,
      score: hunterScore(caught, this.runners.size),
    })
  }

  private segmentIndexAt(now: number) {
    if (now >= this.duration) return this.segments.length
    const i = this.segments.findIndex((s) => now < s.end)
    return i < 0 ? this.segments.length : i
  }

  step(dt: number, now: number): StepEvents {
    const ev: StepEvents = { segmentStarted: null, playStarted: null, segmentClosed: null, landed: null, caught: [], ended: false }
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

    const alive = this.aliveRunners()
    for (const r of alive) {
      const st = this.sticks.get(r.id)
      physics.steer(r, st.x, st.y, dt, 2400, this.runnerSpeed, 6)
      physics.integrate(r, dt)
    }
    physics.collideAll(alive, 0.4)
    for (const r of alive) physics.keepInRect(r, ARENA.left, ARENA.top, ARENA.right, ARENA.bottom, 0.3)
    const hs = this.sticks.get(s.hunterId)
    physics.steer(this.aim, hs.x, hs.y, dt, 3200, AIM_SPEED, 7)
    physics.integrate(this.aim, dt)
    physics.keepInRect(this.aim, ARENA.left, ARENA.top, ARENA.right, ARENA.bottom, 0)

    const c = this.cage
    if (c && !c.landed && now >= c.landAt) {
      c.landed = true
      ev.landed = c
      for (const r of alive) {
        if (Math.hypot(r.x - c.x, r.y - c.y) < CAGE_R) {
          r.caughtAt = c.landAt
          r.vx = 0
          r.vy = 0
          c.caught.push(r.id)
          this.bench.push(r.id)
          ev.caught.push(r.id)
        }
      }
    }
    // 落地後籠子還在地上（收回中），逃跑方不能穿進去
    if (c && c.landed && now < c.landAt + RETRACT_TIME * 0.6) {
      for (const r of this.aliveRunners()) {
        const dx = r.x - c.x
        const dy = r.y - c.y
        const d = Math.hypot(dx, dy)
        const min = CAGE_R + r.r
        if (d < min && d > 1e-6) {
          r.x = c.x + (dx / d) * min
          r.y = c.y + (dy / d) * min
        }
      }
    }
    if (this.runners.size > 0 && this.aliveRunners().length === 0) {
      this.closeSegment(s, now)
      ev.segmentClosed = s
    }
    return ev
  }

  isOver(now: number) {
    return this.ended || now >= this.duration
  }

  /** 時間到：把還開著的段落結算掉（可重複呼叫） */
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
      if (this.ledger.wasHunter(id)) parts.push(`抓 ${this.ledger.hunterCount(id)} 人`)
      parts.push(`存活 ${this.ledger.runnerSeconds(id).toFixed(1)} 秒`)
      parts.push(`${scores[id]} 分`)
      out[id] = parts.join('・')
    }
    return out
  }
}
