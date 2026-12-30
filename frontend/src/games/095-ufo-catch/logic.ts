/**
 * 095 飛碟抓人：純規則，不碰 DOM。
 * - 回合切成 min(4, 人數) 段（見 rounds.ts），每段一位主角駕駛飛碟，其餘逃跑
 * - 飛碟比逃跑方稍快；按 a 放下 BEAM_TIME 秒的光束（放光束時飛碟變慢），光束圈內的逃跑方被抓，移到場邊
 * - 光束結束後 BEAM_COOLDOWN 秒才能再放
 * - 逃跑方全被抓光，這一段提早結束，等下一段開始
 * - 計分：主角 = 抓到人數 ÷ 逃跑方人數 × 100；逃跑方 = 存活秒數 ÷ 可玩秒數 × 100；各段相加
 */
import { physics } from '@/sdk'
import { Ledger, hunterScore, planSegments, round1, runnerScore, type Segment } from './rounds'

export const ARENA = { left: 70, top: 120, right: 1590, bottom: 1040 }
export const ARENA_CX = (ARENA.left + ARENA.right) / 2
export const ARENA_CY = (ARENA.top + ARENA.bottom) / 2
export const RUNNER_R = 30
export const RUNNER_SPEED = 470
export const UFO_R = 64
export const UFO_SPEED = 540
export const BEAM_R = 110
export const BEAM_TIME = 1
export const BEAM_COOLDOWN = 2.5
export const BEAM_SLOW = 0.5

export interface Runner extends physics.Body {
  id: string
  caughtAt: number | null
}

export interface StepEvents {
  segmentStarted: Segment | null
  playStarted: Segment | null
  segmentClosed: Segment | null
  caught: string[]
  ended: boolean
}

export class UfoCatchLogic {
  readonly segments: Segment[]
  readonly ledger: Ledger
  readonly sticks = new physics.StickState()
  cur = -1
  runners = new Map<string, Runner>()
  /** 本段被抓的順序（場邊排隊用） */
  bench: string[] = []
  ufo: physics.Body = { x: ARENA_CX, y: ARENA_CY, vx: 0, vy: 0, r: UFO_R }
  beamStart = -Infinity
  beamReadyAt = 0
  ended = false
  private playAnnounced = -1

  constructor(
    readonly ids: string[],
    readonly duration: number,
    random: () => number,
    readonly beamCooldownMs = BEAM_COOLDOWN,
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

  roleOf(id: string): 'hunter' | 'runner' | null {
    const s = this.segment
    if (!s) return null
    return s.hunterId === id ? 'hunter' : 'runner'
  }

  phase(now: number): 'waiting' | 'intro' | 'play' | 'closed' | 'done' {
    if (this.ended) return 'done'
    const s = this.segment
    if (!s) return 'waiting'
    if (s.closedAt !== null) return 'closed'
    return now < s.playStart ? 'intro' : 'play'
  }

  beamActive(now: number) {
    return now >= this.beamStart && now < this.beamStart + BEAM_TIME
  }

  beamCooldown(now: number) {
    return Math.max(0, this.beamReadyAt - now)
  }

  setStick(id: string, x: number, y: number) {
    if (!this.ids.includes(id)) return
    this.sticks.set(id, Number.isFinite(x) ? x : 0, Number.isFinite(y) ? y : 0)
  }

  onDisconnected(id: string) {
    this.sticks.clear(id)
  }

  /** 主角按 a：放光束。回傳是否成功 */
  pressAction(id: string, now: number): boolean {
    const s = this.segment
    if (!s || s.hunterId !== id || this.phase(now) !== 'play') return false
    if (now < this.beamReadyAt) return false
    this.beamStart = now
    this.beamReadyAt = now + BEAM_TIME + this.beamCooldownMs
    return true
  }

  aliveRunners(): Runner[] {
    return [...this.runners.values()].filter((r) => r.caughtAt === null)
  }

  private openSegment(s: Segment) {
    this.runners.clear()
    this.bench = []
    this.beamStart = -Infinity
    this.beamReadyAt = s.playStart
    this.ufo = { x: ARENA_CX, y: ARENA_CY, vx: 0, vy: 0, r: UFO_R }
    const runnerIds = this.ids.filter((id) => id !== s.hunterId)
    const pts = physics.spawnRing(runnerIds.length, ARENA_CX, ARENA_CY, 360, -Math.PI / 2 + 0.3)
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
    const ev: StepEvents = { segmentStarted: null, playStarted: null, segmentClosed: null, caught: [], ended: false }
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

    // 移動
    const alive = this.aliveRunners()
    for (const r of alive) {
      const st = this.sticks.get(r.id)
      physics.steer(r, st.x, st.y, dt, 2600, RUNNER_SPEED, 6)
      physics.integrate(r, dt)
    }
    physics.collideAll(alive, 0.4)
    for (const r of alive) physics.keepInRect(r, ARENA.left, ARENA.top, ARENA.right, ARENA.bottom, 0.3)
    const hs = this.sticks.get(s.hunterId)
    const speed = this.beamActive(now) ? UFO_SPEED * BEAM_SLOW : UFO_SPEED
    physics.steer(this.ufo, hs.x, hs.y, dt, 2800, speed, 5)
    physics.integrate(this.ufo, dt)
    physics.keepInRect(this.ufo, ARENA.left, ARENA.top, ARENA.right, ARENA.bottom, 0.2)

    // 光束抓人
    if (this.beamActive(now)) {
      for (const r of alive) {
        if (Math.hypot(r.x - this.ufo.x, r.y - this.ufo.y) < BEAM_R + r.r * 0.3) {
          r.caughtAt = now
          r.vx = 0
          r.vy = 0
          this.bench.push(r.id)
          ev.caught.push(r.id)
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
