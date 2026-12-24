import { physics } from '@/sdk'

export type Stage = 1 | 2 | 3

export const STAGE_TRANSITION_SEC = 1.8
export const STUN_DURATION = 1.2
export const HIT_INVULN_DURATION = 0.75
export const PLAYER_R = 28
export const PLAYER_SPEED = 480
export const PLAYER_ACCEL = 2800
export const PLAYER_FRICTION = 7

// 階段 1：城門前（攻城槌破門）
export const STAGE1_BOUNDS = { left: 90, top: 195, right: 1510, bottom: 970 }
export const RAM_ZONE = { x: 1030, y: 420, w: 440, h: 310 }
export const GATE_X = 1540
export const RAM_BASE_DAMAGE = 22
export const RAM_COOLDOWN = 0.65
export const RAM_COMBO_WINDOW = 0.4
export const HAZARD_WARN_SEC = 1.25

// 階段 2：城牆上（閃箭奪鑰匙）
export const STAGE2_BOUNDS = { left: 90, top: 195, right: 1680, bottom: 970 }
export const KEY_SCORE = 30
export const KEY_R = 26
export const DASH_COOLDOWN = 2.0
export const DASH_DURATION = 0.22
export const DASH_SPEED = 1120
export const ARROW_HIT_HALF_H = 14

// 階段 3：王座廳（暗影鎧甲魔王）
export const STAGE3_BOUNDS = { left: 100, top: 345, right: 1820, bottom: 970 }
export const BOSS_Y = 240
export const BOSS_R = 78
export const BOSS_MIN_X = 360
export const BOSS_MAX_X = 1560
export const BOMB_R = 28
export const BOMB_KICK_RANGE = PLAYER_R + BOMB_R + 52
export const BOMB_KICK_COOLDOWN = 0.4
export const BOMB_KICK_SPEED = 980
export const BOMB_DAMAGE = 55
export const BOMB_FUSE_SEC = 7.5
export const BOMB_EXPLODE_RADIUS = 115
export const FIREBALL_R = 22
export const VICTORY_BONUS = 150

export interface CastlePlayer {
  id: string
  body: physics.Body
  facingX: number
  facingY: number
  score: number
  gateDamage: number
  keysCollected: number
  bossDamage: number
  stunLeft: number
  invulnLeft: number
  actionCd: number
  dashLeft: number
  dashVx: number
  dashVy: number
  lastRamAt: number
  ramFlash: number
  disconnected: boolean
}

export interface HazardCircle {
  id: number
  x: number
  y: number
  r: number
  elapsed: number
  warnDuration: number
  kind: 'oil' | 'rock'
}

export interface ArrowProj {
  id: number
  x: number
  y: number
  vx: number
  length: number
}

export interface KeyItem {
  id: number
  x: number
  y: number
  r: number
  bobPhase: number
}

export interface Fireball {
  id: number
  x: number
  y: number
  vx: number
  vy: number
  r: number
}

export interface BombItem {
  id: number
  x: number
  y: number
  vx: number
  vy: number
  r: number
  state: 'idle' | 'kicked'
  fuseLeft: number
  kickerId?: string
}

export interface RamHitEvent {
  playerId: string
  damage: number
  comboCount: number
  mult: number
  x: number
  y: number
}

export interface HazardImpactEvent {
  x: number
  y: number
  r: number
  kind: 'oil' | 'rock'
  hitPlayerIds: string[]
}

export interface KeyPickupEvent {
  playerId: string
  x: number
  y: number
  collected: number
  target: number
}

export interface BossHitEvent {
  playerId: string
  damage: number
  x: number
  y: number
  bossHp: number
  bossMaxHp: number
}

export interface StepEvents {
  ramHits: RamHitEvent[]
  hazardImpacts: HazardImpactEvent[]
  dashes: { playerId: string; x: number; y: number }[]
  keyPickups: KeyPickupEvent[]
  arrowHits: { playerId: string; x: number; y: number }[]
  bombKicks: { playerId: string; x: number; y: number; bombId: number }[]
  bossHits: BossHitEvent[]
  fireballHits: { playerId: string; x: number; y: number }[]
  bombExplodes: { x: number; y: number; hitPlayerIds: string[] }[]
  stageCleared: Stage | null
  victory: boolean
}

export interface ActionResult {
  kind: 'ram' | 'dash' | 'kick' | 'none'
  ram?: RamHitEvent
  dash?: { playerId: string; x: number; y: number }
  kick?: { playerId: string; x: number; y: number; bombId: number }
  stageCleared?: Stage
}

export interface CastleResult {
  scores: Record<string, number>
  details: Record<string, string>
}

export function scaleGateMaxHp(playerCount: number): number {
  const n = Math.max(1, playerCount)
  return 120 + n * 75
}

export function scaleKeyTarget(playerCount: number): number {
  const n = Math.max(1, playerCount)
  return 6 + n * 2
}

export function scaleBossMaxHp(playerCount: number): number {
  const n = Math.max(1, playerCount)
  return 180 + n * 100
}

export function comboMultiplier(count: number): number {
  if (count >= 3) return 2.2
  if (count === 2) return 1.5
  return 1
}

function emptyEvents(): StepEvents {
  return {
    ramHits: [],
    hazardImpacts: [],
    dashes: [],
    keyPickups: [],
    arrowHits: [],
    bombKicks: [],
    bossHits: [],
    fireballHits: [],
    bombExplodes: [],
    stageCleared: null,
    victory: false,
  }
}

export class CastleCrashLogic {
  readonly playerIds: string[]
  readonly duration: number
  readonly players = new Map<string, CastlePlayer>()
  readonly stick = new physics.StickState()

  stage: Stage = 1
  transitionLeft = 0
  clearedStage: Stage | null = null
  now = 0
  ended = false
  victory = false
  private bonusApplied = false
  private nextEntityId = 1

  // 階段 1 狀態
  gateMaxHp: number
  gateHp: number
  ramSwing = 0 // 0..1 攻城槌往前撞擊動畫量
  hazards: HazardCircle[] = []
  private hazardSpawnTimer = 1.2
  private recentRamPresses: { playerId: string; at: number }[] = []

  // 階段 2 狀態
  keysTarget: number
  keysCollected = 0
  arrows: ArrowProj[] = []
  keys: KeyItem[] = []
  private arrowSpawnTimer = 0.8
  private keySpawnTimer = 0.3

  // 階段 3 狀態
  bossMaxHp: number
  bossHp: number
  bossX = 960
  bossVx = 240
  bossHitFlash = 0
  fireballs: Fireball[] = []
  bombs: BombItem[] = []
  private fireballTimer = 1.1
  get volleyIn() { return this.fireballTimer }
  private bombTimer = 1.4

  constructor(
    playerIds: string[],
    duration = 120,
    private rng: () => number = Math.random,
    readonly fuseMs = BOMB_FUSE_SEC,
  ) {
    this.playerIds = [...playerIds]
    this.duration = duration
    const n = Math.max(1, playerIds.length)

    this.gateMaxHp = scaleGateMaxHp(n)
    this.gateHp = this.gateMaxHp
    this.keysTarget = scaleKeyTarget(n)
    this.bossMaxHp = scaleBossMaxHp(n)
    this.bossHp = this.bossMaxHp

    for (const id of playerIds) {
      this.players.set(id, {
        id,
        body: { x: 400, y: 580, vx: 0, vy: 0, r: PLAYER_R, m: 1 },
        facingX: 1,
        facingY: 0,
        score: 0,
        gateDamage: 0,
        keysCollected: 0,
        bossDamage: 0,
        stunLeft: 0,
        invulnLeft: 0,
        actionCd: 0,
        dashLeft: 0,
        dashVx: 0,
        dashVy: 0,
        lastRamAt: -10,
        ramFlash: 0,
        disconnected: false,
      })
    }

    this.placePlayersForStage(1)
  }

  private placePlayersForStage(stage: Stage) {
    const n = this.playerIds.length
    if (stage === 1) {
      const pts = physics.spawnRing(n, 640, 580, Math.min(200, 90 + n * 16), 0)
      this.playerIds.forEach((id, i) => {
        const p = this.players.get(id)!
        p.body.x = pts[i].x
        p.body.y = pts[i].y
        p.body.vx = 0
        p.body.vy = 0
        p.facingX = 1
        p.facingY = 0
        p.stunLeft = 0
        p.invulnLeft = 0.6
        p.actionCd = 0
        p.dashLeft = 0
      })
    } else if (stage === 2) {
      const pts = physics.spawnRing(n, 420, 580, Math.min(210, 95 + n * 16), 0)
      this.playerIds.forEach((id, i) => {
        const p = this.players.get(id)!
        p.body.x = pts[i].x
        p.body.y = pts[i].y
        p.body.vx = 0
        p.body.vy = 0
        p.facingX = 1
        p.facingY = 0
        p.stunLeft = 0
        p.invulnLeft = 0.8
        p.actionCd = 0
        p.dashLeft = 0
      })
    } else {
      const pts = physics.spawnRing(n, 960, 740, Math.min(230, 100 + n * 18), -Math.PI / 2)
      this.playerIds.forEach((id, i) => {
        const p = this.players.get(id)!
        p.body.x = pts[i].x
        p.body.y = pts[i].y
        p.body.vx = 0
        p.body.vy = 0
        p.facingX = 0
        p.facingY = -1
        p.stunLeft = 0
        p.invulnLeft = 0.8
        p.actionCd = 0
        p.dashLeft = 0
      })
    }
  }

  setStick(playerId: string, x: number, y: number) {
    const p = this.players.get(playerId)
    if (!p || p.disconnected) return
    this.stick.set(playerId, x, y)
  }

  setDisconnected(playerId: string, disconnected: boolean) {
    const p = this.players.get(playerId)
    if (!p) return
    p.disconnected = disconnected
    if (disconnected) {
      this.stick.clear(playerId)
    }
  }

  isInRamZone(p: CastlePlayer): boolean {
    return (
      p.body.x >= RAM_ZONE.x - PLAYER_R * 0.5 &&
      p.body.x <= RAM_ZONE.x + RAM_ZONE.w + PLAYER_R * 0.5 &&
      p.body.y >= RAM_ZONE.y - PLAYER_R * 0.5 &&
      p.body.y <= RAM_ZONE.y + RAM_ZONE.h + PLAYER_R * 0.5
    )
  }

  /** 玩家按下動作鍵 `a` */
  triggerAction(playerId: string, now = this.now): ActionResult {
    if (this.ended || this.transitionLeft > 0) return { kind: 'none' }
    const p = this.players.get(playerId)
    if (!p || p.disconnected || p.stunLeft > 0 || p.actionCd > 0) return { kind: 'none' }

    if (this.stage === 1) {
      if (!this.isInRamZone(p)) return { kind: 'none' }
      p.actionCd = RAM_COOLDOWN
      p.lastRamAt = now
      p.ramFlash = 0.28

      // 清理超過 0.4 秒的合擊記錄，計算不同玩家合擊數
      this.recentRamPresses = this.recentRamPresses.filter((r) => now - r.at <= RAM_COMBO_WINDOW)
      this.recentRamPresses.push({ playerId, at: now })
      const uniqueIds = new Set(this.recentRamPresses.map((r) => r.playerId))
      const comboCount = uniqueIds.size
      const mult = comboMultiplier(comboCount)
      const damage = Math.round(RAM_BASE_DAMAGE * mult)

      this.gateHp = Math.max(0, this.gateHp - damage)
      p.gateDamage += damage
      p.score += damage
      this.ramSwing = 1

      const ram: RamHitEvent = {
        playerId,
        damage,
        comboCount,
        mult,
        x: GATE_X,
        y: RAM_ZONE.y + RAM_ZONE.h / 2,
      }

      let stageCleared: Stage | undefined
      if (this.gateHp <= 0) {
        this.advanceToStage(2, 1)
        stageCleared = 1
      }

      return { kind: 'ram', ram, stageCleared }
    }

    if (this.stage === 2) {
      p.actionCd = DASH_COOLDOWN
      p.dashLeft = DASH_DURATION
      p.invulnLeft = Math.max(p.invulnLeft, DASH_DURATION + 0.08)

      const s = this.stick.get(playerId)
      const sl = physics.len(s.x, s.y)
      let dx = p.facingX
      let dy = p.facingY
      if (sl > 0.15) {
        dx = s.x / sl
        dy = -s.y / sl
      }
      const dl = physics.len(dx, dy) || 1
      p.dashVx = (dx / dl) * DASH_SPEED
      p.dashVy = (dy / dl) * DASH_SPEED
      p.body.vx = p.dashVx
      p.body.vy = p.dashVy

      return { kind: 'dash', dash: { playerId, x: p.body.x, y: p.body.y } }
    }

    // 階段 3：踢離自己最近的未引爆炸彈砸向魔王
    let bestBomb: BombItem | null = null
    let bestDist = BOMB_KICK_RANGE
    for (const b of this.bombs) {
      if (b.state !== 'idle') continue
      const d = Math.hypot(b.x - p.body.x, b.y - p.body.y)
      if (d <= bestDist) {
        bestDist = d
        bestBomb = b
      }
    }
    if (!bestBomb) return { kind: 'none' }

    p.actionCd = BOMB_KICK_COOLDOWN
    bestBomb.state = 'kicked'
    bestBomb.kickerId = playerId
    bestBomb.fuseLeft = 4.0

    // 朝魔王目前位置瞄準踢出
    const dx = this.bossX - bestBomb.x
    const dy = BOSS_Y - bestBomb.y
    const dist = Math.hypot(dx, dy) || 1
    bestBomb.vx = (dx / dist) * BOMB_KICK_SPEED
    bestBomb.vy = (dy / dist) * BOMB_KICK_SPEED

    return {
      kind: 'kick',
      kick: { playerId, x: bestBomb.x, y: bestBomb.y, bombId: bestBomb.id },
    }
  }

  private advanceToStage(nextStage: Stage, justCleared: Stage) {
    this.clearedStage = justCleared
    this.stage = nextStage
    this.transitionLeft = STAGE_TRANSITION_SEC
    // 清空前階段物件
    this.hazards = []
    this.recentRamPresses = []
    this.arrows = []
    this.keys = []
    this.fireballs = []
    this.bombs = []
    this.placePlayersForStage(nextStage)

    if (nextStage === 2) {
      this.arrowSpawnTimer = 0.7
      this.keySpawnTimer = 0.2
      // 預先生成 2 把鑰匙讓畫面立刻有目標
      this.spawnKey()
      this.spawnKey()
    } else if (nextStage === 3) {
      this.bossX = 960
      this.bossVx = 240
      this.fireballTimer = 1.0
      this.bombTimer = 1.1
    }
  }

  step(dt: number, now: number): StepEvents {
    this.now = now
    const ev = emptyEvents()
    if (this.ended) return ev

    const safeDt = Math.min(Math.max(dt, 0), 0.1)

    if (now >= this.duration) {
      this.ended = true
      return ev
    }

    // 階段轉場過場倒數
    if (this.transitionLeft > 0) {
      this.transitionLeft = Math.max(0, this.transitionLeft - safeDt)
      if (this.transitionLeft === 0) {
        this.clearedStage = null
      }
      // 過場期間衰減視覺動畫
      this.ramSwing = Math.max(0, this.ramSwing - safeDt * 3.5)
      this.bossHitFlash = Math.max(0, this.bossHitFlash - safeDt * 3)
      return ev
    }

    // 1. 更新玩家移動與計時器
    const bounds = this.currentBounds()
    const bodies: physics.Body[] = []
    for (const id of this.playerIds) {
      const p = this.players.get(id)!
      p.stunLeft = Math.max(0, p.stunLeft - safeDt)
      p.invulnLeft = Math.max(0, p.invulnLeft - safeDt)
      p.actionCd = Math.max(0, p.actionCd - safeDt)
      p.ramFlash = Math.max(0, p.ramFlash - safeDt)

      if (p.dashLeft > 0) {
        p.dashLeft = Math.max(0, p.dashLeft - safeDt)
        p.body.vx = p.dashVx
        p.body.vy = p.dashVy
      } else if (p.stunLeft > 0 || p.disconnected) {
        // 暈眩或斷線時快速減速
        const f = Math.exp(-10 * safeDt)
        p.body.vx *= f
        p.body.vy *= f
      } else {
        const s = this.stick.get(id)
        physics.steer(p.body, s.x, s.y, safeDt, PLAYER_ACCEL, PLAYER_SPEED, PLAYER_FRICTION)
        const sl = physics.len(s.x, s.y)
        if (sl > 0.15) {
          p.facingX = s.x / sl
          p.facingY = -s.y / sl
        }
      }

      physics.integrate(p.body, safeDt)
      physics.keepInRect(p.body, bounds.left, bounds.top, bounds.right, bounds.bottom, 0.25)
      bodies.push(p.body)
    }

    // 玩家彼此溫和推開（合作模式不彈飛彼此）
    physics.collideAll(bodies, 0.2)
    for (const id of this.playerIds) {
      const p = this.players.get(id)!
      physics.keepInRect(p.body, bounds.left, bounds.top, bounds.right, bounds.bottom, 0.2)
    }

    // 2. 依目前階段推進專屬機制
    if (this.stage === 1) {
      this.stepStage1(safeDt, ev)
    } else if (this.stage === 2) {
      this.stepStage2(safeDt, ev)
    } else {
      this.stepStage3(safeDt, ev)
    }

    return ev
  }

  private currentBounds() {
    if (this.stage === 1) return STAGE1_BOUNDS
    if (this.stage === 2) return STAGE2_BOUNDS
    return STAGE3_BOUNDS
  }

  private stepStage1(dt: number, ev: StepEvents) {
    this.ramSwing = Math.max(0, this.ramSwing - dt * 4.2)

    // 定期掉落滾油 / 石塊預警紅圈
    this.hazardSpawnTimer -= dt
    if (this.hazardSpawnTimer <= 0) {
      const n = this.playerIds.length
      const burst = n >= 6 ? 2 : 1
      for (let i = 0; i < burst; i++) {
        this.spawnStage1Hazard()
      }
      this.hazardSpawnTimer = Math.max(0.85, 1.45 - n * 0.06) + this.rng() * 0.45
    }

    const remaining: HazardCircle[] = []
    for (const h of this.hazards) {
      h.elapsed += dt
      if (h.elapsed >= h.warnDuration) {
        const hitPlayerIds: string[] = []
        for (const id of this.playerIds) {
          const p = this.players.get(id)!
          if (p.invulnLeft > 0) continue
          if (physics.circlesOverlap(p.body.x, p.body.y, PLAYER_R * 0.85, h.x, h.y, h.r)) {
            p.stunLeft = STUN_DURATION
            p.invulnLeft = STUN_DURATION + HIT_INVULN_DURATION
            hitPlayerIds.push(id)
          }
        }
        ev.hazardImpacts.push({ x: h.x, y: h.y, r: h.r, kind: h.kind, hitPlayerIds })
      } else {
        remaining.push(h)
      }
    }
    this.hazards = remaining
  }

  private spawnStage1Hazard() {
    // 65% 機率落在攻城槌周圍製造走位刺激感，35% 隨機落在場內
    let x: number
    let y: number
    if (this.rng() < 0.65) {
      x = RAM_ZONE.x - 40 + this.rng() * (RAM_ZONE.w + 40)
      y = RAM_ZONE.y - 60 + this.rng() * (RAM_ZONE.h + 120)
    } else {
      x = STAGE1_BOUNDS.left + 120 + this.rng() * (STAGE1_BOUNDS.right - STAGE1_BOUNDS.left - 240)
      y = STAGE1_BOUNDS.top + 80 + this.rng() * (STAGE1_BOUNDS.bottom - STAGE1_BOUNDS.top - 160)
    }
    x = Math.max(STAGE1_BOUNDS.left + 85, Math.min(STAGE1_BOUNDS.right - 70, x))
    y = Math.max(STAGE1_BOUNDS.top + 85, Math.min(STAGE1_BOUNDS.bottom - 85, y))
    this.hazards.push({
      id: this.nextEntityId++,
      x,
      y,
      r: 78 + Math.round(this.rng() * 14),
      elapsed: 0,
      warnDuration: HAZARD_WARN_SEC,
      kind: this.rng() < 0.5 ? 'oil' : 'rock',
    })
  }

  private stepStage2(dt: number, ev: StepEvents) {
    const n = this.playerIds.length
    const maxKeys = Math.min(6, 2 + Math.ceil(n / 2))

    // 補刷金色鑰匙
    if (this.keys.length < maxKeys) {
      this.keySpawnTimer -= dt
      if (this.keySpawnTimer <= 0) {
        this.spawnKey()
        this.keySpawnTimer = 0.55
      }
    }

    // 玩家撿取鑰匙
    const keptKeys: KeyItem[] = []
    for (const k of this.keys) {
      k.bobPhase += dt * 4
      let pickedBy: CastlePlayer | null = null
      for (const id of this.playerIds) {
        const p = this.players.get(id)!
        if (p.stunLeft > 0) continue
        if (physics.circlesOverlap(p.body.x, p.body.y, PLAYER_R + 6, k.x, k.y, k.r)) {
          pickedBy = p
          break
        }
      }
      if (pickedBy) {
        pickedBy.keysCollected += 1
        pickedBy.score += KEY_SCORE
        this.keysCollected += 1
        ev.keyPickups.push({
          playerId: pickedBy.id,
          x: k.x,
          y: k.y,
          collected: this.keysCollected,
          target: this.keysTarget,
        })
      } else {
        keptKeys.push(k)
      }
    }
    this.keys = keptKeys

    if (this.keysCollected >= this.keysTarget) {
      ev.stageCleared = 2
      this.advanceToStage(3, 2)
      return
    }

    // 城牆右側發射橫向弓箭彈幕
    this.arrowSpawnTimer -= dt
    if (this.arrowSpawnTimer <= 0) {
      const volley = 2 + Math.floor(this.rng() * 2) // 每波 2~3 支
      const laneH = (STAGE2_BOUNDS.bottom - STAGE2_BOUNDS.top - 80) / 7
      const usedLanes = new Set<number>()
      for (let i = 0; i < volley; i++) {
        let lane = Math.floor(this.rng() * 7)
        let guard = 0
        while (usedLanes.has(lane) && guard < 10) {
          lane = (lane + 1) % 7
          guard++
        }
        usedLanes.add(lane)
        const ay = STAGE2_BOUNDS.top + 45 + lane * laneH + this.rng() * 26
        const speed = 520 + this.rng() * 180
        this.arrows.push({
          id: this.nextEntityId++,
          x: STAGE2_BOUNDS.right + 40,
          y: ay,
          vx: -speed,
          length: 76,
        })
      }
      this.arrowSpawnTimer = 0.85 + this.rng() * 0.35
    }

    // 更新弓箭飛行與碰撞
    const keptArrows: ArrowProj[] = []
    for (const a of this.arrows) {
      a.x += a.vx * dt
      if (a.x + a.length < STAGE2_BOUNDS.left - 40) continue

      let hit = false
      for (const id of this.playerIds) {
        const p = this.players.get(id)!
        if (p.invulnLeft > 0 || p.dashLeft > 0) continue
        if (
          physics.circleHitsRect(
            p.body.x,
            p.body.y,
            PLAYER_R * 0.82,
            a.x - a.length * 0.5,
            a.y - ARROW_HIT_HALF_H,
            a.length,
            ARROW_HIT_HALF_H * 2,
          )
        ) {
          p.stunLeft = STUN_DURATION
          p.invulnLeft = STUN_DURATION + HIT_INVULN_DURATION
          ev.arrowHits.push({ playerId: id, x: a.x, y: a.y })
          hit = true
          break
        }
      }
      if (!hit) keptArrows.push(a)
    }
    this.arrows = keptArrows
  }

  private spawnKey() {
    const x = STAGE2_BOUNDS.left + 120 + this.rng() * (STAGE2_BOUNDS.right - STAGE2_BOUNDS.left - 300)
    const y = STAGE2_BOUNDS.top + 70 + this.rng() * (STAGE2_BOUNDS.bottom - STAGE2_BOUNDS.top - 140)
    this.keys.push({
      id: this.nextEntityId++,
      x,
      y,
      r: KEY_R,
      bobPhase: this.rng() * Math.PI * 2,
    })
  }

  private stepStage3(dt: number, ev: StepEvents) {
    this.bossHitFlash = Math.max(0, this.bossHitFlash - dt * 3.5)
    const enraged = this.bossHp <= this.bossMaxHp * 0.5
    const speedScale = enraged ? 1.32 : 1

    // 魔王左右巡航
    this.bossX += this.bossVx * speedScale * dt
    if (this.bossX < BOSS_MIN_X) {
      this.bossX = BOSS_MIN_X
      this.bossVx = Math.abs(this.bossVx)
    } else if (this.bossX > BOSS_MAX_X) {
      this.bossX = BOSS_MAX_X
      this.bossVx = -Math.abs(this.bossVx)
    }

    // 魔王丟火球彈幕
    this.fireballTimer -= dt
    if (this.fireballTimer <= 0) {
      const count = enraged ? 4 : 3
      const baseSpread = enraged ? 1.15 : 0.9
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1) - 0.5
        const angle = Math.PI / 2 + t * baseSpread + (this.rng() - 0.5) * 0.14
        const sp = (enraged ? 430 : 365) + this.rng() * 55
        this.fireballs.push({
          id: this.nextEntityId++,
          x: this.bossX,
          y: BOSS_Y + BOSS_R * 0.6,
          vx: Math.cos(angle) * sp,
          vy: Math.sin(angle) * sp,
          r: FIREBALL_R,
        })
      }
      this.fireballTimer = (enraged ? 1.25 : 1.6) + this.rng() * 0.35
    }

    // 魔王掉落未引爆的發光炸彈
    const idleBombs = this.bombs.filter((b) => b.state === 'idle').length
    const maxIdleBombs = Math.min(5, 2 + Math.ceil(this.playerIds.length / 2))
    this.bombTimer -= dt
    if (this.bombTimer <= 0 && idleBombs < maxIdleBombs) {
      this.spawnBossBomb()
      this.bombTimer = Math.max(1.2, 2.0 - this.playerIds.length * 0.08) + this.rng() * 0.45
    }

    // 更新火球
    const keptFireballs: Fireball[] = []
    for (const f of this.fireballs) {
      f.x += f.vx * dt
      f.y += f.vy * dt
      if (
        f.x < STAGE3_BOUNDS.left - 80 ||
        f.x > STAGE3_BOUNDS.right + 80 ||
        f.y > STAGE3_BOUNDS.bottom + 80
      ) {
        continue
      }
      let hit = false
      for (const id of this.playerIds) {
        const p = this.players.get(id)!
        if (p.invulnLeft > 0) continue
        if (physics.circlesOverlap(p.body.x, p.body.y, PLAYER_R * 0.85, f.x, f.y, f.r)) {
          p.stunLeft = STUN_DURATION
          p.invulnLeft = STUN_DURATION + HIT_INVULN_DURATION
          ev.fireballHits.push({ playerId: id, x: f.x, y: f.y })
          hit = true
          break
        }
      }
      if (!hit) keptFireballs.push(f)
    }
    this.fireballs = keptFireballs

    // 更新炸彈
    const keptBombs: BombItem[] = []
    for (const b of this.bombs) {
      b.fuseLeft -= dt
      if (b.state === 'kicked') {
        // 溫和追蹤魔王位置，避免魔王高速巡航時踢出的炸彈擦邊落空
        const tx = this.bossX - b.x
        const ty = BOSS_Y - b.y
        const tdist = Math.hypot(tx, ty) || 1
        b.vx = (tx / tdist) * BOMB_KICK_SPEED
        b.vy = (ty / tdist) * BOMB_KICK_SPEED
        b.x += b.vx * dt
        b.y += b.vy * dt

        // 檢查是否砸中魔王
        if (physics.circlesOverlap(b.x, b.y, b.r + 6, this.bossX, BOSS_Y, BOSS_R)) {
          this.bossHp = Math.max(0, this.bossHp - BOMB_DAMAGE)
          this.bossHitFlash = 1
          if (b.kickerId) {
            const kicker = this.players.get(b.kickerId)
            if (kicker) {
              kicker.bossDamage += BOMB_DAMAGE
              kicker.score += BOMB_DAMAGE
            }
            ev.bossHits.push({
              playerId: b.kickerId,
              damage: BOMB_DAMAGE,
              x: this.bossX,
              y: BOSS_Y,
              bossHp: this.bossHp,
              bossMaxHp: this.bossMaxHp,
            })
          }
          if (this.bossHp <= 0) {
            this.handleVictory(ev)
            return
          }
          continue
        }

        // 飛出畫面外則移除
        if (b.y < 60 || b.x < 40 || b.x > 1880 || b.y > 1060) {
          continue
        }
        keptBombs.push(b)
      } else {
        // 未踢炸彈：落地減速 + 引信倒數
        b.x += b.vx * dt
        b.y += b.vy * dt
        const f = Math.exp(-5 * dt)
        b.vx *= f
        b.vy *= f
        b.x = Math.max(STAGE3_BOUNDS.left + 60, Math.min(STAGE3_BOUNDS.right - 60, b.x))
        b.y = Math.max(STAGE3_BOUNDS.top + 60, Math.min(STAGE3_BOUNDS.bottom - 60, b.y))

        if (b.fuseLeft <= 0) {
          const hitPlayerIds: string[] = []
          for (const id of this.playerIds) {
            const p = this.players.get(id)!
            if (p.invulnLeft > 0) continue
            if (physics.circlesOverlap(p.body.x, p.body.y, PLAYER_R, b.x, b.y, BOMB_EXPLODE_RADIUS)) {
              p.stunLeft = STUN_DURATION
              p.invulnLeft = STUN_DURATION + HIT_INVULN_DURATION
              hitPlayerIds.push(id)
            }
          }
          ev.bombExplodes.push({ x: b.x, y: b.y, hitPlayerIds })
          continue
        }
        keptBombs.push(b)
      }
    }
    this.bombs = keptBombs
  }

  private spawnBossBomb() {
    const targetX = STAGE3_BOUNDS.left + 160 + this.rng() * (STAGE3_BOUNDS.right - STAGE3_BOUNDS.left - 320)
    const targetY = STAGE3_BOUNDS.top + 110 + this.rng() * (STAGE3_BOUNDS.bottom - STAGE3_BOUNDS.top - 220)
    this.bombs.push({
      id: this.nextEntityId++,
      x: targetX,
      y: targetY,
      vx: (this.rng() - 0.5) * 90,
      vy: 60 + this.rng() * 80,
      r: BOMB_R,
      state: 'idle',
      fuseLeft: this.fuseMs,
    })
  }

  private handleVictory(ev: StepEvents) {
    this.victory = true
    this.ended = true
    ev.stageCleared = 3
    ev.victory = true
    if (!this.bonusApplied) {
      this.bonusApplied = true
      for (const p of this.players.values()) {
        p.score += VICTORY_BONUS
      }
    }
  }

  isOver(now = this.now): boolean {
    if (this.ended) return true
    if (now >= this.duration) {
      this.ended = true
      return true
    }
    return false
  }

  getResult(now = this.now): CastleResult | null {
    if (!this.isOver(now)) return null
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    for (const id of this.playerIds) {
      const p = this.players.get(id)!
      scores[id] = Math.round(p.score)
      const tag = this.victory ? '🏆 ' : ''
      details[id] = `${tag}破門 ${p.gateDamage} · 鑰匙 ${p.keysCollected} · 魔王 ${p.bossDamage}`
    }
    return { scores, details }
  }
}
