/**
 * 061 落石閃避：純規則與物理邏輯，不碰 DOM。
 * - 2～8 人在共用峽谷場地自由移動（physics.steer + keepInRect + 輕微 collideAll）
 * - 天空不斷掉落岩石：先出現預警圈（1.15s 隨時間縮短至 0.75s），落地瞬間對圈內玩家造成命中淘汰
 * - 隨時間推移落石更頻繁、偶爾出現巨型落石
 * - 生存制計分：存活秒數（精確到 0.1 秒），活到最後或最後唯一存活者額外 +10 分
 * - 只剩 ≤1 人存活（開局 ≥2 人時）或時間到結束
 */
import { physics } from '@/sdk'

export const ARENA = { left: 90, top: 115, right: 1830, bottom: 1030 }
export const PLAYER_R = 30
export const ACCEL = 2600
export const MAX_SPEED = 480
export const FRICTION = 6.5
export const WALL_BOUNCE = 0.35
export const PLAYER_BOUNCE = 0.35

export const WARN_MAX = 1.15
export const WARN_MIN = 0.75
export const GIANT_EXTRA_WARN = 0.18
export const FIRST_ROCK_AT = 0.6
export const SPAWN_GAP_START = 0.85
export const SPAWN_GAP_END = 0.24
export const SURVIVOR_BONUS = 10

export type RockSize = 'normal' | 'large' | 'giant'

export const ROCK_RADIUS: Record<RockSize, number> = {
  normal: 58,
  large: 86,
  giant: 128,
}

export interface PlayerState extends physics.Body {
  id: string
  alive: boolean
  /** 被淘汰的時間（秒）；存活者為 null */
  eliminatedAt: number | null
  /** 移動朝向角（純視覺用） */
  facing: number
}

export interface Rock {
  id: number
  x: number
  y: number
  r: number
  size: RockSize
  spawnAt: number
  warnDur: number
  impactAt: number
  rotation: number
  seed: number
}

export interface ImpactEvent {
  rock: Rock
  eliminated: string[]
}

export interface StepResult {
  spawned: Rock[]
  impacts: ImpactEvent[]
  ended: boolean
}

export function round1(v: number): number {
  return Math.round(v * 10) / 10
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

export class RockDodgeLogic {
  players = new Map<string, PlayerState>()
  rocks: Rock[] = []
  sticks = new physics.StickState()
  nextSpawnAt = FIRST_ROCK_AT
  ended = false
  endedAt: number | null = null
  lastNow = 0
  private seq = 0

  constructor(
    readonly ids: string[],
    readonly duration: number,
    private random: () => number,
    readonly survivorBonus = SURVIVOR_BONUS,
  ) {
    const cx = (ARENA.left + ARENA.right) / 2
    const cy = (ARENA.top + ARENA.bottom) / 2
    const ringR = Math.min(270, 140 + ids.length * 16)
    const pts = physics.spawnRing(ids.length, cx, cy, ringR)
    ids.forEach((id, i) => {
      const pt = pts[i]
      this.players.set(id, {
        id,
        x: pt.x,
        y: pt.y,
        vx: 0,
        vy: 0,
        r: PLAYER_R,
        m: 1,
        alive: true,
        eliminatedAt: null,
        facing: 0,
      })
    })
  }

  setInput(id: string, x: number, y: number) {
    if (!this.players.has(id)) return
    this.sticks.set(id, Number.isFinite(x) ? x : 0, Number.isFinite(y) ? y : 0)
  }

  clearInput(id: string) {
    this.sticks.clear(id)
  }

  alivePlayers(): PlayerState[] {
    const list: PlayerState[] = []
    for (const id of this.ids) {
      const p = this.players.get(id)!
      if (p.alive) list.push(p)
    }
    return list
  }

  aliveCount(): number {
    let n = 0
    this.players.forEach((p) => {
      if (p.alive) n++
    })
    return n
  }

  isOver(now: number): boolean {
    if (this.ended) return true
    if (now >= this.duration) return true
    const alive = this.aliveCount()
    if (this.ids.length >= 2) return alive <= 1
    return alive === 0
  }

  /** 依目前時間計算預警秒數（從 1.15 秒縮短至 0.75 秒） */
  warnDuration(now: number, size: RockSize = 'normal'): number {
    const progress = clamp(now / Math.max(1, this.duration), 0, 1)
    const base = lerp(WARN_MAX, WARN_MIN, progress)
    return size === 'giant' ? Math.max(0.85, base + GIANT_EXTRA_WARN) : base
  }

  /** 依目前時間計算落石生成間隔 */
  spawnInterval(now: number): number {
    const progress = clamp(now / Math.max(1, this.duration), 0, 1)
    return lerp(SPAWN_GAP_START, SPAWN_GAP_END, progress)
  }

  /** 同時在空中等待落下的落石數量上限 */
  maxActiveRocks(now: number): number {
    const progress = clamp(now / Math.max(1, this.duration), 0, 1)
    return Math.round(lerp(3, 10, progress))
  }

  private pickSize(now: number): RockSize {
    const progress = clamp(now / Math.max(1, this.duration), 0, 1)
    const roll = this.random()
    // 前 8 秒不出巨型落石，之後從 8% 漸增至 22%
    const giantChance = now < 8 ? 0 : lerp(0.08, 0.22, progress)
    if (roll < giantChance) return 'giant'
    if (roll < giantChance + 0.26) return 'large'
    return 'normal'
  }

  private pickSpot(r: number): { x: number; y: number } {
    const margin = Math.max(40, r * 0.6)
    const minX = ARENA.left + margin
    const maxX = ARENA.right - margin
    const minY = ARENA.top + margin
    const maxY = ARENA.bottom - margin

    // 35% 機率瞄準一名存活玩家附近（帶隨機偏移），迫使大家走位
    const alive = this.alivePlayers()
    if (alive.length > 0 && this.random() < 0.35) {
      const target = alive[Math.floor(this.random() * alive.length)]
      const ang = this.random() * Math.PI * 2
      const dist = this.random() * 95
      return {
        x: clamp(target.x + Math.cos(ang) * dist, minX, maxX),
        y: clamp(target.y + Math.sin(ang) * dist, minY, maxY),
      }
    }

    // 其餘均勻隨機，盡量避開和現存預警落石完全重疊
    let best = { x: minX + this.random() * (maxX - minX), y: minY + this.random() * (maxY - minY), clearance: -Infinity }
    for (let attempt = 0; attempt < 10; attempt++) {
      const x = minX + this.random() * (maxX - minX)
      const y = minY + this.random() * (maxY - minY)
      let clearance = Infinity
      for (const other of this.rocks) {
        clearance = Math.min(clearance, Math.hypot(other.x - x, other.y - y) - (other.r + r) * 0.65)
      }
      if (clearance > 0) return { x, y }
      if (clearance > best.clearance) best = { x, y, clearance }
    }
    return { x: best.x, y: best.y }
  }

  spawnRock(now: number, opts?: { x?: number; y?: number; size?: RockSize; warnDur?: number }): Rock {
    const size = opts?.size ?? this.pickSize(now)
    const r = ROCK_RADIUS[size]
    const spot = opts?.x !== undefined && opts?.y !== undefined ? { x: opts.x, y: opts.y } : this.pickSpot(r)
    const warnDur = opts?.warnDur ?? this.warnDuration(now, size)
    const rock: Rock = {
      id: ++this.seq,
      x: spot.x,
      y: spot.y,
      r,
      size,
      spawnAt: now,
      warnDur,
      impactAt: now + warnDur,
      rotation: this.random() * Math.PI * 2,
      seed: this.random(),
    }
    this.rocks.push(rock)
    return rock
  }

  /** 判定玩家中心是否在落石殺傷範圍內（稍微寬容一點邊緣，手感更公平） */
  hitsPlayer(rock: Rock, p: PlayerState): boolean {
    const hitR = rock.r + p.r * 0.65
    const dx = p.x - rock.x
    const dy = p.y - rock.y
    return dx * dx + dy * dy < hitR * hitR
  }

  private finish(at: number) {
    if (this.ended) return
    this.ended = true
    this.endedAt = clamp(at, 0, this.duration)
  }

  /** 推進 dt 秒 */
  step(dt: number, now: number): StepResult {
    const spawned: Rock[] = []
    const impacts: ImpactEvent[] = []

    if (this.ended) {
      this.lastNow = now
      return { spawned, impacts, ended: true }
    }

    const clampedNow = Math.min(now, this.duration)
    this.lastNow = clampedNow

    if (dt > 0) {
      const stepDt = Math.min(dt, 0.1)
      // 1. 存活玩家移動與邊界限制
      const alive = this.alivePlayers()
      for (const p of alive) {
        const s = this.sticks.get(p.id)
        physics.steer(p, s.x, s.y, stepDt, ACCEL, MAX_SPEED, FRICTION)
        physics.integrate(p, stepDt)
        physics.keepInRect(p, ARENA.left, ARENA.top, ARENA.right, ARENA.bottom, WALL_BOUNCE)
        if (Math.hypot(p.vx, p.vy) > 25) {
          p.facing = Math.atan2(p.vy, p.vx)
        }
      }
      // 2. 存活玩家之間輕微互推
      if (alive.length >= 2) {
        physics.collideAll(alive, PLAYER_BOUNCE)
        for (const p of alive) {
          physics.keepInRect(p, ARENA.left, ARENA.top, ARENA.right, ARENA.bottom, WALL_BOUNCE)
        }
      }
    }

    // 3. 檢查到期落石（依落地時間排序，先落地的先結算）
    const due = this.rocks.filter((r) => clampedNow >= r.impactAt).sort((a, b) => a.impactAt - b.impactAt)
    if (due.length > 0) {
      const dueIds = new Set(due.map((r) => r.id))
      this.rocks = this.rocks.filter((r) => !dueIds.has(r.id))
      for (const rock of due) {
        const eliminated: string[] = []
        for (const id of this.ids) {
          const p = this.players.get(id)!
          if (!p.alive) continue
          if (this.hitsPlayer(rock, p)) {
            p.alive = false
            p.vx = 0
            p.vy = 0
            p.eliminatedAt = clamp(rock.impactAt, 0, this.duration)
            eliminated.push(id)
          }
        }
        impacts.push({ rock, eliminated })
        if (this.isOver(rock.impactAt)) {
          this.finish(rock.impactAt)
          return { spawned, impacts, ended: true }
        }
      }
    }

    // 4. 檢查時間到或提前結束
    if (this.isOver(now)) {
      this.finish(now)
      return { spawned, impacts, ended: true }
    }

    // 5. 生成新落石（距離結束太近就不再生成落地不了的石頭）
    const maxActive = this.maxActiveRocks(clampedNow)
    if (clampedNow >= this.nextSpawnAt && this.rocks.length < maxActive && clampedNow < this.duration - 0.5) {
      spawned.push(this.spawnRock(clampedNow))
      // 後期偶爾一次連掉兩顆增加緊張感
      const progress = clamp(clampedNow / Math.max(1, this.duration), 0, 1)
      if (progress > 0.45 && this.rocks.length < maxActive && this.random() < lerp(0.15, 0.4, (progress - 0.45) / 0.55)) {
        spawned.push(this.spawnRock(clampedNow))
      }
      const gap = this.spawnInterval(clampedNow)
      this.nextSpawnAt = clampedNow + gap * (0.8 + this.random() * 0.4)
    }

    return { spawned, impacts, ended: false }
  }

  /** 某位玩家的存活秒數（精確到 0.1 秒） */
  survivedSec(id: string): number {
    const p = this.players.get(id)
    if (!p) return 0
    const endT = this.endedAt ?? Math.min(this.lastNow, this.duration)
    return round1(p.alive ? endT : (p.eliminatedAt ?? endT))
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    const endT = this.endedAt ?? Math.min(this.lastNow, this.duration)
    this.players.forEach((p, id) => {
      if (p.alive) {
        out[id] = round1(round1(endT) + this.survivorBonus)
      } else {
        out[id] = round1(p.eliminatedAt ?? endT)
      }
    })
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    const endT = this.endedAt ?? Math.min(this.lastNow, this.duration)
    const aliveN = this.aliveCount()
    this.players.forEach((p, id) => {
      if (p.alive) {
        const sec = round1(endT).toFixed(1)
        out[id] = aliveN === 1 && this.ids.length >= 2 ? `最後生還 ${sec} 秒 (+${this.survivorBonus})` : `存活 ${sec} 秒 (+${this.survivorBonus})`
      } else {
        const sec = round1(p.eliminatedAt ?? endT).toFixed(1)
        out[id] = `存活 ${sec} 秒`
      }
    })
    return out
  }
}
