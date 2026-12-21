/**
 * 081 光波對決：純邏輯模組（不碰 DOM）。
 * - 2～8 人共用高空霓虹圓形能量舞台（physics.spawnRing 出生）
 * - 圓台半徑隨時間緩慢縮小，玩家間用 physics.collideAll 互撞
 * - 搖桿控制移動與面朝方向；按「光波」（冷卻 0.85 秒）朝面朝方向發射高速發光能量波（不會打中自己）
 * - 被光波擊中的對手承受強力擊退衝量與閃光計時；被擊飛出圓形舞台邊緣即淘汰
 * - 計分（生存制）：存活秒數（精確到 0.1 秒），最後唯一倖存者或撐滿 60 秒者額外 +10 分，
 *   每次用光波擊落對手額外 +3 分。只剩 ≤1 人存活（多人局）或時間到（60 秒）結束。
 */
import { physics } from '@/sdk'

export const CX = 960
export const CY = 565
export const START_R = 445
export const MIN_R = 140
export const WARN_BAND = 56
export const SHRINK_DELAY = 5
export const SPAWN_R = 240
export const PLAYER_R = 36

export const ACCEL = 2200
export const MAX_SPEED = 440
export const FRICTION = 5.0
export const KNOCKBACK_DRAG = 2.6
export const MAX_KNOCKBACK_SPEED = 1150

export const RESTITUTION = 0.95

export const WAVE_COOLDOWN = 0.85
export const WAVE_SPEED = 1060
export const WAVE_R = 24
export const WAVE_LIFETIME = 1.1
// At spawn there are 205 units to the rim. Leave room for a counter-steer.
export const WAVE_KNOCKBACK = 555
export const HIT_FLASH_DURATION = 0.35

export const KO_WINDOW = 4.0
export const KO_BONUS = 3
export const SURVIVOR_BONUS = 10

export interface WavePlayer extends physics.Body {
  id: string
  alive: boolean
  /** 淘汰時的存活秒數（存活中為 null） */
  eliminatedAt: number | null
  /** 面朝方向（單位向量，Canvas 座標系） */
  dirX: number
  dirY: number
  /** 剩餘光波冷卻時間（秒） */
  waveCd: number
  /** 被光波擊中後的閃光計時（秒） */
  hitFlashTimer: number
  /** 最後一次被誰的光波擊中 */
  lastWaveHitBy: string | null
  lastWaveHitAt: number
  /** 用光波擊落對手次數 */
  waveKOs: number
  /** 淘汰瞬間的速度（供墜落動畫用） */
  fallVx: number
  fallVy: number
}

export interface LightWave {
  id: number
  /** extra seconds to move on the first step (network delay of the fire press) */
  catchUp?: number
  ownerId: string
  x: number
  y: number
  prevX: number
  prevY: number
  vx: number
  vy: number
  dirX: number
  dirY: number
  r: number
  age: number
}

export interface WaveHitEvent {
  waveId: number
  attackerId: string
  victimId: string
  x: number
  y: number
  dirX: number
  dirY: number
}

export interface BodyCollideEvent {
  a: string
  b: string
  x: number
  y: number
  impact: number
}

export interface EliminateEvent {
  playerId: string
  x: number
  y: number
  killerId: string | null
  survived: number
}

export interface StepResult {
  waveHits: WaveHitEvent[]
  collisions: BodyCollideEvent[]
  eliminations: EliminateEvent[]
  ended: boolean
}

export class LightWaveLogic {
  readonly players = new Map<string, WavePlayer>()
  readonly stick = new physics.StickState()
  waves: LightWave[] = []
  private nextWaveId = 1
  arenaRadius = START_R
  lastNow = 0
  ended = false
  endedAt: number | null = null

  constructor(
    readonly ids: string[],
    readonly duration: number,
    _random: () => number = Math.random,
    readonly waveCooldownMs = WAVE_COOLDOWN,
  ) {
    const spots = physics.spawnRing(ids.length, CX, CY, SPAWN_R)
    ids.forEach((id, i) => {
      const sp = spots[i]
      const toCenterLen = Math.hypot(CX - sp.x, CY - sp.y) || 1
      this.players.set(id, {
        id,
        x: sp.x,
        y: sp.y,
        vx: 0,
        vy: 0,
        r: PLAYER_R,
        m: 1,
        alive: true,
        eliminatedAt: null,
        dirX: (CX - sp.x) / toCenterLen,
        dirY: (CY - sp.y) / toCenterLen,
        waveCd: 0,
        hitFlashTimer: 0,
        lastWaveHitBy: null,
        lastWaveHitAt: -Infinity,
        waveKOs: 0,
        fallVx: 0,
        fallVy: 0,
      })
    })
  }

  /** 設定玩家搖桿輸入（-1..1，y 往上為正） */
  setStick(id: string, x: number, y: number) {
    if (!this.players.has(id)) return
    this.stick.set(id, x, y)
    const p = this.players.get(id)!
    if (!p.alive) return
    const s = this.stick.get(id)
    const sLen = physics.len(s.x, s.y)
    if (sLen > 0.15) {
      p.dirX = s.x / sLen
      p.dirY = -s.y / sLen // 搖桿 y 往上為正 → Canvas y 往下為正
    }
  }

  /** 斷線時歸零輸入 */
  clearInput(id: string) {
    this.stick.clear(id)
  }

  /** 發射光波；成功回傳建立的光波，冷卻中、已淘汰或已結束回傳 null */
  fireWave(id: string, lagSec = 0): LightWave | null {
    if (this.ended) return null
    const p = this.players.get(id)
    if (!p || !p.alive || p.waveCd > 0) return null

    const s = this.stick.get(id)
    const sLen = physics.len(s.x, s.y)
    if (sLen > 0.15) {
      p.dirX = s.x / sLen
      p.dirY = -s.y / sLen
    }

    const dirLen = Math.hypot(p.dirX, p.dirY) || 1
    const dx = p.dirX / dirLen
    const dy = p.dirY / dirLen
    const spawnDist = PLAYER_R + WAVE_R * 0.55
    const sx = p.x + dx * spawnDist
    const sy = p.y + dy * spawnDist

    const wave: LightWave = {
      id: this.nextWaveId++,
      ownerId: id,
      x: sx,
      y: sy,
      prevX: p.x + dx * (PLAYER_R * 0.6),
      prevY: p.y + dy * (PLAYER_R * 0.6),
      vx: dx * WAVE_SPEED,
      vy: dy * WAVE_SPEED,
      dirX: dx,
      dirY: dy,
      r: WAVE_R,
      age: 0,
      // fired `lagSec` ago on the phone: the first step moves it that much further (hit-tested along the way)
      catchUp: Math.min(0.3, Math.max(0, lagSec)),
    }
    this.waves.push(wave)
    p.waveCd = this.waveCooldownMs
    return wave
  }

  /** 計算時間 now 時的舞台半徑 */
  radiusAt(now: number): number {
    if (now <= SHRINK_DELAY) return START_R
    const span = Math.max(1, this.duration - SHRINK_DELAY)
    const t = Math.min(1, Math.max(0, (now - SHRINK_DELAY) / span))
    return START_R + (MIN_R - START_R) * t
  }

  aliveCount(): number {
    let count = 0
    this.players.forEach((p) => {
      if (p.alive) count++
    })
    return count
  }

  isOver(now: number): boolean {
    if (this.ended) return true
    if (now >= this.duration) return true
    if (this.ids.length >= 2 && this.aliveCount() <= 1) return true
    if (this.ids.length === 1 && this.aliveCount() === 0) return true
    return false
  }

  step(dt: number, now: number): StepResult {
    const waveHits: WaveHitEvent[] = []
    const collisions: BodyCollideEvent[] = []
    const eliminations: EliminateEvent[] = []

    if (this.ended) {
      this.lastNow = now
      return { waveHits, collisions, eliminations, ended: true }
    }
    if (now >= this.duration) {
      this.ended = true
      this.endedAt = this.duration
      this.lastNow = now
      this.arenaRadius = this.radiusAt(this.duration)
      return { waveHits, collisions, eliminations, ended: true }
    }
    if (dt <= 0) {
      this.lastNow = now
      return { waveHits, collisions, eliminations, ended: false }
    }

    dt = Math.min(dt, 0.1)
    this.lastNow = now
    this.arenaRadius = this.radiusAt(now)

    const aliveList: WavePlayer[] = []

    // 1. 更新玩家冷卻、移動與面朝方向
    for (const id of this.ids) {
      const p = this.players.get(id)!
      if (!p.alive) continue

      if (p.waveCd > 0) p.waveCd = Math.max(0, p.waveCd - dt)
      if (p.hitFlashTimer > 0) p.hitFlashTimer = Math.max(0, p.hitFlashTimer - dt)

      const s = this.stick.get(id)
      const sLen = physics.len(s.x, s.y)
      if (sLen > 0.15) {
        p.dirX = s.x / sLen
        p.dirY = -s.y / sLen
      }

      // 被光波大力擊飛時允許超出一般最高速自然衰減，保留爽快擊退手感
      const curSp = physics.len(p.vx, p.vy)
      if (curSp > MAX_SPEED) {
        const cap = Math.max(MAX_SPEED, curSp * Math.exp(-KNOCKBACK_DRAG * dt))
        physics.steer(p, s.x, s.y, dt, ACCEL * 0.85, Math.min(MAX_KNOCKBACK_SPEED, cap), KNOCKBACK_DRAG)
      } else {
        physics.steer(p, s.x, s.y, dt, ACCEL, MAX_SPEED, FRICTION)
      }

      physics.integrate(p, dt)
      aliveList.push(p)
    }

    // 2. 更新所有光波並檢查命中（使用線段距離避免高速穿透，且不會打中自己）
    const keptWaves: LightWave[] = []
    for (const w of this.waves) {
      w.prevX = w.x
      w.prevY = w.y
      const mv = dt + (w.catchUp ?? 0)
      w.catchUp = 0
      w.x += w.vx * mv
      w.y += w.vy * mv
      w.age += mv

      if (w.age > WAVE_LIFETIME || w.x < -120 || w.x > 2040 || w.y < -120 || w.y > 1200) {
        continue
      }

      let hitTarget: WavePlayer | null = null
      let bestDistSq = Infinity

      for (const p of aliveList) {
        if (p.id === w.ownerId) continue
        const hitR = p.r + w.r
        const dSq = pointToSegmentDistSq(p.x, p.y, w.prevX, w.prevY, w.x, w.y)
        if (dSq <= hitR * hitR && dSq < bestDistSq) {
          bestDistSq = dSq
          hitTarget = p
        }
      }

      if (hitTarget) {
        // 施加強力擊退衝量
        hitTarget.vx += w.dirX * WAVE_KNOCKBACK
        hitTarget.vy += w.dirY * WAVE_KNOCKBACK
        const sp = physics.len(hitTarget.vx, hitTarget.vy)
        if (sp > MAX_KNOCKBACK_SPEED) {
          const k = MAX_KNOCKBACK_SPEED / sp
          hitTarget.vx *= k
          hitTarget.vy *= k
        }
        hitTarget.hitFlashTimer = HIT_FLASH_DURATION
        hitTarget.lastWaveHitBy = w.ownerId
        hitTarget.lastWaveHitAt = now

        waveHits.push({
          waveId: w.id,
          attackerId: w.ownerId,
          victimId: hitTarget.id,
          x: hitTarget.x - w.dirX * (hitTarget.r * 0.5),
          y: hitTarget.y - w.dirY * (hitTarget.r * 0.5),
          dirX: w.dirX,
          dirY: w.dirY,
        })
        continue
      }

      keptWaves.push(w)
    }
    this.waves = keptWaves

    // 3. 玩家間兩兩互撞
    physics.collideAll(aliveList, RESTITUTION, (i, j, impact) => {
      const a = aliveList[i]
      const b = aliveList[j]
      if (impact > 30) {
        collisions.push({
          a: a.id,
          b: b.id,
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
          impact,
        })
      }
    })

    // 4. 淘汰判定：玩家中心超出圓形舞台邊緣即淘汰
    for (const p of aliveList) {
      const dist = Math.hypot(p.x - CX, p.y - CY)
      if (dist > this.arenaRadius) {
        p.alive = false
        p.eliminatedAt = round1(now)
        p.fallVx = p.vx
        p.fallVy = p.vy

        let killerId: string | null = null
        if (p.lastWaveHitBy && p.lastWaveHitBy !== p.id && now - p.lastWaveHitAt <= KO_WINDOW) {
          const killer = this.players.get(p.lastWaveHitBy)
          if (killer) {
            killer.waveKOs += 1
            killerId = killer.id
          }
        }
        p.lastWaveHitBy = null
        p.lastWaveHitAt = -Infinity

        eliminations.push({
          playerId: p.id,
          x: p.x,
          y: p.y,
          killerId,
          survived: p.eliminatedAt,
        })
      }
    }

    if (this.isOver(now)) {
      this.ended = true
      this.endedAt = now
    }

    return { waveHits, collisions, eliminations, ended: this.ended }
  }

  /**
   * 計算最終分數：
   * - 淘汰者：存活秒數（精確到 0.1 秒）+ 光波擊落對手數 × 3
   * - 最後唯一倖存者或撐滿 duration 者：存活秒數（精確到 0.1 秒）+ 10 + 光波擊落對手數 × 3
   */
  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    const endTime = round1(Math.min(this.duration, this.endedAt ?? this.lastNow))
    const aliveCnt = this.aliveCount()
    const reachedFullTime = endTime >= this.duration
    const grantsSurvivorBonus = reachedFullTime || (this.ids.length >= 2 && aliveCnt === 1)

    for (const id of this.ids) {
      const p = this.players.get(id)!
      const base = p.alive ? endTime + (grantsSurvivorBonus ? SURVIVOR_BONUS : 0) : (p.eliminatedAt ?? 0)
      out[id] = round1(base + p.waveKOs * KO_BONUS)
    }
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    for (const id of this.ids) {
      const p = this.players.get(id)!
      const ko = p.waveKOs > 0 ? ` · ⚡擊落×${p.waveKOs}` : ''
      out[id] = p.alive ? `🏆 存活${ko}` : `⏱ ${(p.eliminatedAt ?? 0).toFixed(1)}秒${ko}`
    }
    return out
  }
}

function pointToSegmentDistSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const abx = bx - ax
  const aby = by - ay
  const lenSq = abx * abx + aby * aby
  if (lenSq <= 1e-8) {
    const dx = px - ax
    const dy = py - ay
    return dx * dx + dy * dy
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq))
  const nx = ax + abx * t
  const ny = ay + aby * t
  const dx = px - nx
  const dy = py - ny
  return dx * dx + dy * dy
}

function round1(v: number) {
  return Math.round(v * 10) / 10
}
