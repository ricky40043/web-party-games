/**
 * 082 寒流來襲：純邏輯模組（不碰 DOM）。
 * - 2～8 人共用雪原場地（physics.spawnRing 出生，physics.steer + keepInRect + collideAll 互撞搶位）
 * - 波次進行：每波在場上隨機位置點亮 2～3 座溫暖營火／暖爐（後期縮減為 1～2 座）
 *   - 預警期（warning）：由 2.8 秒隨波次縮短至 1.6 秒，顯示倒數與吹雪風向
 *   - 寒流期（blizzard）：暴風雪橫掃全場持續 2.0 秒；位於所有暖爐安全圈外超過 0.35 秒即結成冰塊淘汰
 *   - 休整期（calm）：每波之間短暫平靜後點亮下一波營火
 * - 生存制計分：存活秒數（精確到 0.1 秒），最後唯一倖存者或撐滿 duration 秒者額外 +10 分。
 *   只剩 ≤1 人存活（多人局）或時間到結束。
 */
import { physics } from '@/sdk'

export const ARENA_LEFT = 90
export const ARENA_RIGHT = 1830
export const ARENA_TOP = 140
export const ARENA_BOTTOM = 1010
export const CX = (ARENA_LEFT + ARENA_RIGHT) / 2
export const CY = (ARENA_TOP + ARENA_BOTTOM) / 2

export const SPAWN_R = 200
export const PLAYER_R = 36

export const ACCEL = 2500
export const MAX_SPEED = 520
export const FRICTION = 5.5
export const WALL_BOUNCE = 0.4
export const RESTITUTION = 0.95

export const INITIAL_CALM = 0.7
export const INTER_WAVE_CALM = 0.85
export const BLIZZARD_DURATION = 2.0
export const FREEZE_LIMIT = 0.35
export const WARMUP_RATE = 2.5
export const SURVIVOR_BONUS = 10

export type WavePhase = 'calm' | 'warning' | 'blizzard'

export interface Heater {
  id: number
  x: number
  y: number
  radius: number
}

export interface ColdPlayer extends physics.Body {
  id: string
  alive: boolean
  /** 淘汰時的存活秒數（存活中為 null） */
  eliminatedAt: number | null
  /** 是否已結成冰塊 */
  frozen: boolean
  /** 寒流期間待在所有暖爐安全圈外的累積秒數 */
  chillTime: number
  /** 目前是否位於任一座暖爐安全圈內 */
  inWarmZone: boolean
  /** 撐過的完整寒流波次數 */
  wavesSurvived: number
  /** 面向方向（視覺用） */
  dirX: number
  dirY: number
}

export interface HitEvent {
  a: string
  b: string
  x: number
  y: number
  impact: number
}

export interface FreezeEvent {
  playerId: string
  x: number
  y: number
  survived: number
}

export interface StepResult {
  hits: HitEvent[]
  freezes: FreezeEvent[]
  phaseChanged: WavePhase | null
  waveStarted: number | null
  ended: boolean
}

export function round1(v: number): number {
  return Math.round(v * 10) / 10
}

/** 依波次計算預警秒數（由 2.8s 隨波次縮短至 1.6s） */
export function warningDurationForWave(wave: number): number {
  const w = Math.max(1, wave)
  return Math.max(1.6, round1(2.8 - (w - 1) * 0.2))
}

/** 依波次決定本波暖爐數量（前期 2～3 座，後期縮減為 1～2 座） */
export function heaterCountForWave(wave: number, playerCount: number): number {
  if (wave <= 2) return playerCount <= 2 ? 2 : 3
  if (wave <= 5) return 2
  return playerCount >= 6 && wave % 2 === 0 ? 2 : 1
}

/** 依波次決定暖爐安全圈半徑 */
export function heaterRadiusForWave(wave: number): number {
  if (wave === 1) return 155
  if (wave === 2) return 145
  if (wave === 3) return 138
  if (wave === 4) return 132
  if (wave === 5) return 126
  return 120
}

export class ColdFrontLogic {
  readonly players = new Map<string, ColdPlayer>()
  readonly stick = new physics.StickState()

  wave = 0
  phase: WavePhase = 'calm'
  phaseTimer = INITIAL_CALM
  phaseDuration = INITIAL_CALM
  /** 吹雪風向：1 向右吹，-1 向左吹 */
  windDir: 1 | -1 = 1
  heaters: Heater[] = []
  private prevHeaters: Heater[] = []
  private nextHeaterId = 1

  lastNow = 0
  ended = false
  endedAt: number | null = null

  constructor(
    readonly ids: string[],
    readonly duration: number,
    private random: () => number = Math.random,
    readonly blizzardSeconds = BLIZZARD_DURATION,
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
        frozen: false,
        chillTime: 0,
        inWarmZone: false,
        wavesSurvived: 0,
        dirX: (CX - sp.x) / toCenterLen,
        dirY: (CY - sp.y) / toCenterLen,
      })
    })
  }

  /** 設定玩家搖桿輸入（-1..1，y 往上為正） */
  setStick(id: string, x: number, y: number) {
    const p = this.players.get(id)
    if (!p || !p.alive) return
    this.stick.set(id, x, y)
    const l = Math.hypot(x, y)
    if (l > 0.15) {
      p.dirX = x / l
      p.dirY = -y / l
    }
  }

  /** 斷線時歸零該玩家輸入 */
  clearInput(id: string) {
    this.stick.clear(id)
  }

  /** 檢查座標是否位於任一座暖爐安全圈內 */
  isInAnyWarmZone(x: number, y: number): boolean {
    for (const h of this.heaters) {
      const dx = x - h.x
      const dy = y - h.y
      if (dx * dx + dy * dy <= h.radius * h.radius) return true
    }
    return false
  }

  /** 生成新一波暖爐並進入寒流預警 */
  private startNextWave() {
    this.wave += 1
    this.prevHeaters = this.heaters
    this.heaters = this.spawnHeaters(this.wave)
    this.windDir = this.random() < 0.5 ? 1 : -1
    this.phase = 'warning'
    this.phaseDuration = warningDurationForWave(this.wave)
    this.phaseTimer = this.phaseDuration
  }

  private spawnHeaters(wave: number): Heater[] {
    const count = heaterCountForWave(wave, this.ids.length)
    const radius = heaterRadiusForWave(wave)
    const pad = radius + 38
    const minX = ARENA_LEFT + pad
    const maxX = ARENA_RIGHT - pad
    const minY = ARENA_TOP + pad
    const maxY = ARENA_BOTTOM - pad

    const spawned: Heater[] = []
    for (let i = 0; i < count; i++) {
      let bestX = CX
      let bestY = CY
      let bestScore = -Infinity

      for (let attempt = 0; attempt < 36; attempt++) {
        const x = minX + this.random() * (maxX - minX)
        const y = minY + this.random() * (maxY - minY)

        // 與同波已生成暖爐保持足夠距離
        let minSameDist = Infinity
        for (const other of spawned) {
          const d = Math.hypot(x - other.x, y - other.y)
          if (d < minSameDist) minSameDist = d
        }
        const requiredSame = radius * 2 + 130
        if (spawned.length > 0 && minSameDist < requiredSame) {
          // 仍保留作為備選以防萬一，但扣分
          if (minSameDist > bestScore) {
            bestScore = minSameDist - 1000
            bestX = x
            bestY = y
          }
          continue
        }

        // 盡量避開上一波暖爐中心，促使玩家跑位
        let minPrevDist = Infinity
        for (const prev of this.prevHeaters) {
          const d = Math.hypot(x - prev.x, y - prev.y)
          if (d < minPrevDist) minPrevDist = d
        }
        const score = Math.min(minPrevDist, 450)
        if (score > bestScore) {
          bestScore = score
          bestX = x
          bestY = y
        }
        if (minPrevDist >= 220) break
      }

      spawned.push({
        id: this.nextHeaterId++,
        x: bestX,
        y: bestY,
        radius,
      })
    }
    return spawned
  }

  /** 推進一步物理、波次與結冰判定 */
  step(dt: number, now: number): StepResult {
    this.lastNow = now
    const hits: HitEvent[] = []
    const freezes: FreezeEvent[] = []
    let phaseChanged: WavePhase | null = null
    let waveStarted: number | null = null

    if (this.ended) {
      return { hits, freezes, phaseChanged, waveStarted, ended: true }
    }

    const clampedDt = Math.min(Math.max(dt, 0), 0.1)

    // 1. 推進波次階段計時
    this.phaseTimer -= clampedDt
    if (this.phaseTimer <= 0) {
      if (this.phase === 'calm') {
        this.startNextWave()
        phaseChanged = 'warning'
        waveStarted = this.wave
      } else if (this.phase === 'warning') {
        this.phase = 'blizzard'
        this.phaseDuration = this.blizzardSeconds
        this.phaseTimer = this.blizzardSeconds
        phaseChanged = 'blizzard'
      } else {
        // 暴風雪結束，存活者計數 +1 並清零受寒時間
        for (const p of this.players.values()) {
          if (p.alive) {
            p.wavesSurvived += 1
            p.chillTime = 0
          }
        }
        this.heaters = []
        this.phase = 'calm'
        this.phaseDuration = INTER_WAVE_CALM
        this.phaseTimer = INTER_WAVE_CALM
        phaseChanged = 'calm'
      }
    }

    // 2. 存活玩家移動物理
    const aliveList: ColdPlayer[] = []
    for (const p of this.players.values()) {
      if (!p.alive) continue
      const s = this.stick.get(p.id)
      physics.steer(p, s.x, s.y, clampedDt, ACCEL, MAX_SPEED, FRICTION)
      physics.integrate(p, clampedDt)
      physics.keepInRect(p, ARENA_LEFT, ARENA_TOP, ARENA_RIGHT, ARENA_BOTTOM, WALL_BOUNCE)
      const sp = Math.hypot(p.vx, p.vy)
      if (sp > 25 && Math.hypot(s.x, s.y) <= 0.15) {
        p.dirX = p.vx / sp
        p.dirY = p.vy / sp
      }
      aliveList.push(p)
    }

    // 3. 玩家兩兩互撞推擠（搶奪暖爐位置！）
    physics.collideAll(aliveList, RESTITUTION, (ai, bi, impact) => {
      const a = aliveList[ai]
      const b = aliveList[bi]
      // 撞後再次確保不超出牆外
      physics.keepInRect(a, ARENA_LEFT, ARENA_TOP, ARENA_RIGHT, ARENA_BOTTOM, WALL_BOUNCE)
      physics.keepInRect(b, ARENA_LEFT, ARENA_TOP, ARENA_RIGHT, ARENA_BOTTOM, WALL_BOUNCE)
      if (impact > 90) {
        hits.push({
          a: a.id,
          b: b.id,
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
          impact,
        })
      }
    })

    // 4. 更新暖圈狀態與暴風雪結冰淘汰判定
    for (const p of aliveList) {
      const warm = this.heaters.length > 0 && this.isInAnyWarmZone(p.x, p.y)
      p.inWarmZone = warm

      if (this.phase === 'blizzard') {
        if (warm) {
          p.chillTime = Math.max(0, p.chillTime - clampedDt * WARMUP_RATE)
        } else {
          p.chillTime += clampedDt
          if (p.chillTime > FREEZE_LIMIT) {
            p.alive = false
            p.frozen = true
            p.eliminatedAt = round1(Math.min(now, this.duration))
            p.vx = 0
            p.vy = 0
            this.stick.clear(p.id)
            freezes.push({
              playerId: p.id,
              x: p.x,
              y: p.y,
              survived: p.eliminatedAt,
            })
          }
        }
      } else {
        p.chillTime = 0
      }
    }

    // 5. 結束條件檢查
    if (this.checkEnded(now)) {
      this.ended = true
      this.endedAt = Math.min(now, this.duration)
    }

    return { hits, freezes, phaseChanged, waveStarted, ended: this.ended }
  }

  aliveCount(): number {
    let n = 0
    for (const p of this.players.values()) if (p.alive) n++
    return n
  }

  private checkEnded(now: number): boolean {
    if (now >= this.duration) return true
    const alive = this.aliveCount()
    if (this.ids.length > 1) return alive <= 1
    return alive === 0
  }

  isOver(now = this.lastNow): boolean {
    return this.ended || this.checkEnded(now)
  }

  /**
   * 計算分數：
   * - 淘汰者：存活秒數（精確到 0.1 秒）
   * - 最後唯一倖存者或撐滿 duration 秒者：存活秒數 + 10 分
   */
  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    const endTime = round1(Math.min(this.endedAt ?? this.lastNow, this.duration))
    const alive = this.aliveCount()
    const reachedFullTime = endTime >= round1(this.duration)
    const hasSoleSurvivor = alive === 1

    for (const id of this.ids) {
      const p = this.players.get(id)!
      if (p.alive) {
        const bonus = hasSoleSurvivor || reachedFullTime ? SURVIVOR_BONUS : 0
        out[id] = round1(endTime + bonus)
      } else {
        out[id] = round1(p.eliminatedAt ?? 0)
      }
    }
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    const endTime = round1(Math.min(this.endedAt ?? this.lastNow, this.duration))
    const alive = this.aliveCount()
    const reachedFullTime = endTime >= round1(this.duration)
    const hasSoleSurvivor = alive === 1

    for (const id of this.ids) {
      const p = this.players.get(id)!
      if (p.alive) {
        if (hasSoleSurvivor && this.ids.length > 1) {
          out[id] = `🔥 唯一倖存！${endTime.toFixed(1)} 秒 (+${SURVIVOR_BONUS})`
        } else if (reachedFullTime) {
          out[id] = `🔥 撐過寒流！${endTime.toFixed(1)} 秒 (+${SURVIVOR_BONUS})`
        } else {
          out[id] = `🔥 存活 ${endTime.toFixed(1)} 秒`
        }
      } else {
        const t = round1(p.eliminatedAt ?? 0)
        out[id] = `🧊 結冰淘汰 · ${t.toFixed(1)} 秒`
      }
    }
    return out
  }
}
