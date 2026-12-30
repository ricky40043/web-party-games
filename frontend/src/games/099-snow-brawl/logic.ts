/**
 * 099 雪球大亂鬥：純邏輯（不碰 DOM）。
 *
 * 每段一位「雪人王」（體型大、血多、雪球大），其他人是挑戰方。搖桿移動，按 a 朝面向丟雪球（1 秒冷卻）。
 * 雪人王血量歸零 → 挑戰方贏；挑戰方被打中 3 次就本段出局，全部出局 → 雪人王贏；時間到該段結束。
 *
 * 每段每人換成 0～100 的同一尺度，最後相加做個人排名：
 *  - 雪人王：60 × 擊中次數 ÷（挑戰方人數 × 3）＋ 40 × 存活比例
 *  - 挑戰方：60 × 擊中雪人王次數 ÷ 平均分攤量（雪人王血量 ÷ 挑戰方人數），最多 90 ＋ 40 × 存活比例
 * 段結束時還站著就算存活滿分（提早打倒雪人王的挑戰方也是）。
 */
import * as physics from '@/sdk/physics'
import { rotation } from '@/sdk/teams'

export const ARENA = { left: 60, top: 130, right: 1860, bottom: 1040 }
export const PREP = 2
export const MAX_TURNS = 4
export const KING_R = 78
export const CH_R = 38
export const KING_SPEED = 380
export const CH_SPEED = 480
export const KING_BALL_R = 30
export const CH_BALL_R = 14
export const KING_BALL_SPEED = 820
export const CH_BALL_SPEED = 980
export const BALL_LIFE = 1.3
export const COOLDOWN_MS = 1000
export const CH_HP = 3
/** 挑戰方被打中後的短暫無敵（秒），避免同一顆大雪球連扣 */
export const INVULN = 0.6
export const KING_INVULN = 0.12

export const kingHpFor = (challengers: number) => 3 + 3 * challengers

export interface Fighter extends physics.Body {
  id: string
  king: boolean
  hp: number
  maxHp: number
  alive: boolean
  /** 出局時的本段可玩秒數 */
  outAt: number | null
  faceX: number
  faceY: number
  hitAt: number
  hits: number
}

export interface Ball {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  owner: string
  fromKing: boolean
  born: number
}

export interface Tally {
  points: number
  kingHits: number
  hitsOnKing: number
  kingTurns: number
  kingWins: number
}

export type BrawlEvent =
  | { type: 'throw'; id: string; king: boolean }
  | { type: 'hit'; by: string; target: string; out: boolean; king: boolean; x: number; y: number }
  | { type: 'segmentEnd'; index: number; king: string; kingWon: boolean | null }
  | { type: 'segmentStart'; index: number; king: string }
  | { type: 'go' }

export class SnowBrawlLogic {
  readonly order: string[]
  readonly turns: number
  readonly segLen: number
  readonly activeLen: number
  segIndex = 0
  segStart = 0
  fighters: Fighter[] = []
  balls: Ball[] = []
  over = false
  readonly tally = new Map<string, Tally>()
  readonly sticks = new physics.StickState()
  private lastThrow = new Map<string, number>()
  private wentLive = false

  constructor(
    readonly ids: string[],
    readonly duration: number,
    random: () => number,
    readonly challengerHealth: number = CH_HP,
  ) {
    this.turns = Math.max(1, Math.min(ids.length, MAX_TURNS))
    this.order = rotation(ids, this.turns, random)
    this.segLen = duration / this.turns
    this.activeLen = Math.max(1, this.segLen - PREP)
    ids.forEach((id) => this.tally.set(id, { points: 0, kingHits: 0, hitsOnKing: 0, kingTurns: 0, kingWins: 0 }))
    this.startSegment(0)
  }

  get king(): string {
    return this.order[Math.min(this.segIndex, this.order.length - 1)]
  }

  fighter(id: string) {
    return this.fighters.find((f) => f.id === id)
  }

  activeTime(now: number) {
    return now - this.segStart - PREP
  }

  inPrep(now: number) {
    return this.activeTime(now) < 0
  }

  setStick(id: string, x: number, y: number) {
    if (!this.tally.has(id)) return
    this.sticks.set(id, x, y)
  }

  release(id: string) {
    this.sticks.clear(id)
  }

  private startSegment(now: number) {
    this.segStart = now
    this.balls = []
    this.wentLive = false
    this.lastThrow.clear()
    const king = this.king
    const others = this.ids.filter((id) => id !== king)
    const hp = kingHpFor(others.length)
    const midY = (ARENA.top + ARENA.bottom) / 2
    this.fighters = [
      this.makeFighter(king, true, ARENA.right - 260, midY, hp, -1),
      ...others.map((id, i) => {
        const span = ARENA.bottom - ARENA.top - 200
        const y = others.length === 1 ? midY : ARENA.top + 100 + (span * i) / (others.length - 1)
        return this.makeFighter(id, false, ARENA.left + 200 + (i % 2) * 90, y, this.challengerHealth, 1)
      }),
    ]
  }

  private makeFighter(id: string, king: boolean, x: number, y: number, hp: number, faceX: number): Fighter {
    return {
      id,
      king,
      x,
      y,
      vx: 0,
      vy: 0,
      r: king ? KING_R : CH_R,
      m: king ? 4 : 1,
      hp,
      maxHp: hp,
      alive: true,
      outAt: null,
      faceX,
      faceY: 0,
      hitAt: -9,
      hits: 0,
    }
  }

  /** 丟雪球；serverMs 是 ctx.inputTime(input)，冷卻用伺服器時鐘判斷 */
  throwBall(id: string, serverMs: number, now: number): BrawlEvent | null {
    if (this.over || this.inPrep(now)) return null
    const f = this.fighter(id)
    if (!f || !f.alive) return null
    const last = this.lastThrow.get(id)
    if (last !== undefined && serverMs - last < COOLDOWN_MS) return null
    this.lastThrow.set(id, serverMs)
    const speed = f.king ? KING_BALL_SPEED : CH_BALL_SPEED
    const r = f.king ? KING_BALL_R : CH_BALL_R
    this.balls.push({
      x: f.x + f.faceX * (f.r + r + 4),
      y: f.y + f.faceY * (f.r + r + 4),
      vx: f.faceX * speed,
      vy: f.faceY * speed,
      r,
      owner: id,
      fromKing: f.king,
      born: now,
    })
    return { type: 'throw', id, king: f.king }
  }

  /** 距離下次可丟還有幾秒（給手機提示） */
  cooldownLeft(id: string, serverMs: number) {
    const last = this.lastThrow.get(id)
    return last === undefined ? 0 : Math.max(0, (COOLDOWN_MS - (serverMs - last)) / 1000)
  }

  step(dt: number, now: number): BrawlEvent[] {
    const events: BrawlEvent[] = []
    if (this.over) return events
    if (now >= this.duration || now >= this.segStart + this.segLen) {
      this.finishSegment(now, events, null)
      if (this.over || now >= this.duration) {
        this.over = true
        return events
      }
    }
    const t = this.activeTime(now)
    if (t >= 0 && !this.wentLive) {
      this.wentLive = true
      events.push({ type: 'go' })
    }
    // 移動（準備期也可以走位）
    for (const f of this.fighters) {
      if (!f.alive) continue
      const s = this.sticks.get(f.id)
      if (Math.hypot(s.x, s.y) > 0.25) {
        const l = Math.hypot(s.x, s.y)
        f.faceX = s.x / l
        f.faceY = -s.y / l
      }
      physics.steer(f, s.x, s.y, dt, f.king ? 2000 : 2600, f.king ? KING_SPEED : CH_SPEED)
      physics.integrate(f, dt)
      physics.keepInRect(f, ARENA.left, ARENA.top, ARENA.right, ARENA.bottom)
    }
    physics.collideAll(
      this.fighters.filter((f) => f.alive),
      0.5,
    )
    if (t < 0) return events

    // 雪球飛行與命中
    const keep: Ball[] = []
    for (const b of this.balls) {
      b.x += b.vx * dt
      b.y += b.vy * dt
      if (now - b.born > BALL_LIFE || b.x < ARENA.left - 60 || b.x > ARENA.right + 60 || b.y < ARENA.top - 60 || b.y > ARENA.bottom + 60) continue
      let hit = false
      for (const f of this.fighters) {
        if (!f.alive || f.king === b.fromKing) continue
        if (now - f.hitAt < (f.king ? KING_INVULN : INVULN)) continue
        if (!physics.circlesOverlap(b.x, b.y, b.r, f.x, f.y, f.r)) continue
        hit = true
        f.hp--
        f.hitAt = now
        f.vx += Math.sign(b.vx || 1) * (f.king ? 120 : 320)
        f.vy += (b.vy / (Math.hypot(b.vx, b.vy) || 1)) * (f.king ? 120 : 320)
        const shooter = this.tally.get(b.owner)!
        const fs = this.fighter(b.owner)
        if (fs) fs.hits++
        if (b.fromKing) shooter.kingHits++
        else shooter.hitsOnKing++
        const out = f.hp <= 0
        if (out) {
          f.alive = false
          f.outAt = Math.min(this.activeLen, t)
        }
        events.push({ type: 'hit', by: b.owner, target: f.id, out, king: f.king, x: b.x, y: b.y })
        break
      }
      if (!hit) keep.push(b)
    }
    this.balls = keep

    const kingF = this.fighter(this.king)!
    const challengers = this.fighters.filter((f) => !f.king)
    if (!kingF.alive) this.finishSegment(now, events, false)
    else if (challengers.length > 0 && challengers.every((f) => !f.alive)) this.finishSegment(now, events, true)
    return events
  }

  /** 結算一段；kingWon：true 雪人王贏、false 挑戰方贏、null 時間到 */
  private finishSegment(now: number, events: BrawlEvent[], kingWon: boolean | null) {
    const kingId = this.king
    const challengers = this.fighters.filter((f) => !f.king)
    const n = Math.max(1, challengers.length)
    const kingF = this.fighter(kingId)!
    const surv = (f: Fighter) => (f.alive ? 1 : Math.max(0, Math.min(1, (f.outAt ?? 0) / this.activeLen)))
    const kt = this.tally.get(kingId)!
    kt.points += (60 * kingF.hits) / (this.challengerHealth * n) + 40 * surv(kingF)
    kt.kingTurns++
    if (kingWon) kt.kingWins++
    const share = kingF.maxHp / n
    for (const f of challengers) {
      const t = this.tally.get(f.id)!
      t.points += Math.min(90, (60 * f.hits) / share) + 40 * surv(f)
    }
    events.push({ type: 'segmentEnd', index: this.segIndex, king: kingId, kingWon })
    this.segIndex++
    if (this.segIndex >= this.turns) {
      this.over = true
      return
    }
    this.startSegment(now)
    events.push({ type: 'segmentStart', index: this.segIndex, king: this.king })
  }

  isOver(now: number) {
    if (!this.over && now >= this.duration) {
      this.finishSegment(now, [], null)
      this.over = true
    }
    return this.over
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.tally.forEach((t, id) => (out[id] = Math.round(t.points * 10) / 10))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.tally.forEach((t, id) => {
      const king = t.kingTurns > 0 ? `雪人王命中 ${t.kingHits}．` : ''
      out[id] = `${king}打中雪人王 ${t.hitsOnKing} 次・${Math.round(t.points * 10) / 10} 分`
    })
    return out
  }
}
