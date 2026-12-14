/**
 * 298 舞台搶鏡王：純邏輯（1920×1080 俯視座標，不碰 DOM）。
 *
 * 規則（擁有者 2026-12-15 定案）：
 * - 圓形舞台；每位玩家的角色一直原地自轉，手機只能「按住前進」，朝當下面向的方向走。
 * - 聚光燈一開始落在舞台上的隨機位置；第一個走進去的人搶到後，聚光燈就一直跟在他身上，
 *   持有期間每秒累積 1 分（以 0.1 秒計）。其他人要把他撞下舞台，撞下去的人接手聚光燈。
 * - 被撞出舞台要等復活時間，再從舞台邊緣回場。
 * - 三幕各 30 秒、中間休息；最後 30 秒（第三幕）分數最低者變魔王：體型 2 倍、
 *   撞人擊飛力 2 倍、被撞擊飛減半。直到另一位玩家的分數比現任魔王更低才換人。
 */
import type { Body } from '@/sdk/physics'

export const CX = 960
export const CY = 540
export const ACT_COUNT = 3
export const ACT_SEC = 30
export const BREAK_SEC = 3
export const TOTAL_SEC = ACT_COUNT * ACT_SEC + (ACT_COUNT - 1) * BREAK_SEC
/** 最後 30 秒＝第三幕才有魔王 */
export const BOSS_SEC = 30

export const PLAYER_R = 34
/** 自轉速度（弧度／秒）：約 2.4 秒轉一圈 */
export const SPIN_SPEED = 2.6
/** 按住前進時仍會轉，但放慢成這個倍率，才走得出直線 */
export const HOLD_SPIN_FACTOR = 0.3
export const ACCEL = 1500
export const MAX_SPEED = 330
/** 放開後的滑行摩擦（越大停越快） */
export const FRICTION = 3.2
/** 每次碰撞的基本擊退速度＋衝撞速度帶來的額外擊退 */
export const BUMP_BASE = 170
export const BUMP_GAIN = 1.25
/** 同一對玩家兩次擊退之間的最短間隔 */
export const BUMP_COOLDOWN = 0.18
export const BOSS_SCALE = 2
export const BOSS_ATTACK = 2
export const BOSS_DEFENSE = 0.5
export const RESPAWN_SEC = 2
/** 回場後短暫無敵（不會被撞、也不撞人），避免一回來又被撞下去 */
export const SPAWN_GUARD_SEC = 0.8
/** 被撞後這段時間內掉下舞台，都算撞人者的功勞 */
export const CREDIT_SEC = 2.5
export const SPOT_R = 62

export function stageRadius(n: number) {
  return 330 + Math.max(0, Math.min(8, n) - 2) * 22
}

export const roundTenth = (v: number) => Math.round(v * 10) / 10

export type Phase = 'act' | 'break' | 'ended'

export interface StarPlayer {
  id: string
  index: number
  body: Body
  facing: number
  spinDir: 1 | -1
  holding: boolean
  onStage: boolean
  /** 掉下舞台後到回場前的倒數秒數 */
  respawnLeft: number
  guardLeft: number
  score: number
  knockouts: number
  falls: number
  lastHitBy: string | null
  lastHitAt: number
  /** 掉落演出用：掉出時的位置與速度 */
  fallX: number
  fallY: number
  fallVx: number
  fallVy: number
}

export type StarEvent =
  | { type: 'act-start'; act: number }
  | { type: 'break'; act: number }
  | { type: 'grab'; playerId: string }
  | { type: 'steal'; playerId: string; from: string }
  | { type: 'drop'; from: string; x: number; y: number }
  | { type: 'bump'; a: string; b: string; impact: number; x: number; y: number }
  | { type: 'fall'; playerId: string; by: string | null; x: number; y: number }
  | { type: 'respawn'; playerId: string }
  | { type: 'boss'; playerId: string; prev: string | null }
  | { type: 'end' }

export class StageStarLogic {
  readonly players: StarPlayer[]
  readonly radius: number
  /** 經過的邏輯秒數（含休息） */
  now = 0
  phase: Phase = 'act'
  act = 1
  /** 聚光燈持有者；null 表示聚光燈落在 spotX/spotY 等人搶 */
  holder: string | null = null
  spotX = CX
  spotY = CY
  boss: string | null = null
  ended = false
  private byId = new Map<string, StarPlayer>()
  /** 同一對玩家的碰撞冷卻（避免貼在一起時每格都觸發） */
  private pairHitAt = new Map<string, number>()

  constructor(
    ids: string[],
    private random: () => number = Math.random,
    readonly spinSpeed = SPIN_SPEED,
  ) {
    this.radius = stageRadius(ids.length)
    this.players = ids.map((id, index) => {
      const p: StarPlayer = {
        id,
        index,
        body: { x: CX, y: CY, vx: 0, vy: 0, r: PLAYER_R },
        facing: 0,
        spinDir: index % 2 === 0 ? 1 : -1,
        holding: false,
        onStage: true,
        respawnLeft: 0,
        guardLeft: 0,
        score: 0,
        knockouts: 0,
        falls: 0,
        lastHitBy: null,
        lastHitAt: -99,
        fallX: 0,
        fallY: 0,
        fallVx: 0,
        fallVy: 0,
      }
      this.byId.set(id, p)
      return p
    })
    this.setupAct()
  }

  getPlayer(id: string) {
    return this.byId.get(id)
  }

  /** 目前這一幕剩餘秒數（休息時為下一幕開始前的秒數） */
  phaseLeft() {
    const t = this.now
    for (let a = 1; a <= ACT_COUNT; a++) {
      const start = (a - 1) * (ACT_SEC + BREAK_SEC)
      const end = start + ACT_SEC
      if (t < end) return Math.max(0, end - t)
      if (a < ACT_COUNT && t < end + BREAK_SEC) return end + BREAK_SEC - t
    }
    return 0
  }

  timeLeft() {
    return Math.max(0, TOTAL_SEC - this.now)
  }

  isBoss(id: string) {
    return this.boss === id
  }

  scale(id: string) {
    return this.boss === id ? BOSS_SCALE : 1
  }

  setHolding(id: string, holding: boolean) {
    const p = this.byId.get(id)
    if (p) p.holding = holding
  }

  /** 每一幕開場：所有人回到舞台上的出生圈、聚光燈落在隨機位置 */
  private setupAct() {
    const n = this.players.length
    const ring = this.radius * 0.62
    const start = this.random() * Math.PI * 2
    this.players.forEach((p, i) => {
      const a = start + (i / n) * Math.PI * 2
      p.body.x = CX + Math.cos(a) * ring
      p.body.y = CY + Math.sin(a) * ring
      p.body.vx = 0
      p.body.vy = 0
      p.body.r = PLAYER_R * this.scale(p.id)
      p.facing = this.random() * Math.PI * 2
      p.onStage = true
      p.respawnLeft = 0
      p.guardLeft = 0
      p.lastHitBy = null
      p.lastHitAt = -99
    })
    this.holder = null
    this.placeSpotRandom(this.radius * 0.45)
  }

  private placeSpotRandom(maxR: number) {
    // 避開玩家正腳下，讓大家都得走過去搶
    let best = { x: CX, y: CY, d: -1 }
    for (let k = 0; k < 12; k++) {
      const a = this.random() * Math.PI * 2
      const r = Math.sqrt(this.random()) * maxR
      const x = CX + Math.cos(a) * r
      const y = CY + Math.sin(a) * r
      let d = Infinity
      for (const p of this.players) if (p.onStage) d = Math.min(d, Math.hypot(p.body.x - x, p.body.y - y))
      if (d > best.d) best = { x, y, d }
      if (d > SPOT_R + PLAYER_R * 2.5) break
    }
    this.spotX = best.x
    this.spotY = best.y
  }

  /** 第三幕：分數最低者當魔王；同分時維持現任，否則取名單順序較前者 */
  private updateBoss(events: StarEvent[]) {
    if (this.act !== ACT_COUNT || this.phase !== 'act') return
    const lowest = Math.min(...this.players.map((p) => p.score))
    const cur = this.boss ? this.byId.get(this.boss) : undefined
    if (cur && roundTenth(cur.score) <= roundTenth(lowest)) return
    const next = this.players.find((p) => roundTenth(p.score) <= roundTenth(lowest))
    if (!next || next.id === this.boss) return
    const prev = this.boss
    this.boss = next.id
    if (prev) {
      const pp = this.byId.get(prev)
      if (pp) pp.body.r = PLAYER_R
    }
    next.body.r = PLAYER_R * BOSS_SCALE
    // 變大後若超出舞台邊緣，往內收回，不要一變身就掉下去
    if (next.onStage) {
      const d = Math.hypot(next.body.x - CX, next.body.y - CY)
      const maxD = this.radius - next.body.r * 0.6
      if (d > maxD && d > 1e-6) {
        next.body.x = CX + ((next.body.x - CX) / d) * maxD
        next.body.y = CY + ((next.body.y - CY) / d) * maxD
      }
    }
    events.push({ type: 'boss', playerId: next.id, prev })
  }

  /**
   * 推進邏輯時間。慢機器（一格超過 0.05 秒）拆成多個小步，
   * 遊戲時間才會跟真實時間同步、不會拖過伺服器的回合時限，碰撞也不會穿透。
   */
  step(dt: number): StarEvent[] {
    const events: StarEvent[] = []
    let left = Math.min(Math.max(0, dt), 1)
    while (left > 1e-9 && !this.ended) {
      const h = Math.min(left, 0.05)
      events.push(...this.stepOnce(h))
      left -= h
    }
    return events
  }

  private stepOnce(dt: number): StarEvent[] {
    const events: StarEvent[] = []
    if (this.ended || dt <= 0) return events
    const prevNow = this.now
    this.now = Math.min(TOTAL_SEC, this.now + dt)

    // 幕與休息的切換
    const cycle = ACT_SEC + BREAK_SEC
    const actIdx = Math.min(ACT_COUNT - 1, Math.floor(this.now / cycle))
    const inBreak = this.now - actIdx * cycle >= ACT_SEC && actIdx < ACT_COUNT - 1
    if (this.now >= TOTAL_SEC) {
      this.phase = 'ended'
      this.ended = true
      this.players.forEach((p) => (p.holding = false))
      events.push({ type: 'end' })
      return events
    }
    if (this.phase === 'act' && inBreak) {
      this.phase = 'break'
      this.players.forEach((p) => {
        p.body.vx = 0
        p.body.vy = 0
      })
      events.push({ type: 'break', act: this.act })
      return events
    }
    if (this.phase === 'break' && !inBreak) {
      this.phase = 'act'
      this.act = actIdx + 1
      this.setupAct()
      events.push({ type: 'act-start', act: this.act })
      this.updateBoss(events)
      return events
    }
    if (this.phase === 'break') return events

    const actDt = this.now - prevNow
    this.updateBoss(events)
    this.movePlayers(actDt)
    this.resolveCollisions(events)
    this.checkFalls(events)
    this.updateRespawns(actDt, events)
    this.updateSpotlight(actDt, events)
    return events
  }

  private movePlayers(dt: number) {
    for (const p of this.players) {
      if (!p.onStage) continue
      p.guardLeft = Math.max(0, p.guardLeft - dt)
      const spin = this.spinSpeed * (p.holding ? HOLD_SPIN_FACTOR : 1)
      p.facing += p.spinDir * spin * dt
      if (p.facing > Math.PI) p.facing -= Math.PI * 2
      if (p.facing < -Math.PI) p.facing += Math.PI * 2
      const b = p.body
      const before = Math.hypot(b.vx, b.vy)
      if (p.holding) {
        b.vx += Math.cos(p.facing) * ACCEL * dt
        b.vy += Math.sin(p.facing) * ACCEL * dt
      }
      const f = Math.exp(-(p.holding ? FRICTION * 0.5 : FRICTION) * dt)
      b.vx *= f
      b.vy *= f
      const sp = Math.hypot(b.vx, b.vy)
      // 只限制「自己走」的速度：被撞飛時的高速照常隨摩擦衰減，按住也不會再加速
      const cap = Math.max(MAX_SPEED, before * f)
      if (sp > cap) {
        b.vx = (b.vx / sp) * cap
        b.vy = (b.vy / sp) * cap
      }
      b.x += b.vx * dt
      b.y += b.vy * dt
    }
  }

  private attack(id: string) {
    return this.boss === id ? BOSS_ATTACK : 1
  }

  private defense(id: string) {
    return this.boss === id ? BOSS_DEFENSE : 1
  }

  /**
   * 互撞：先分開重疊，再依「誰衝向誰」給擊退。
   * 給對方的擊退＝(基本＋自己衝過去的速度×倍率)×自己的攻擊倍率×對方的防禦倍率。
   */
  private resolveCollisions(events: StarEvent[]) {
    const live = this.players.filter((p) => p.onStage && p.guardLeft <= 0)
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const a = live[i]
        const b = live[j]
        const dx = b.body.x - a.body.x
        const dy = b.body.y - a.body.y
        const dist = Math.hypot(dx, dy)
        const minDist = a.body.r + b.body.r
        if (dist >= minDist) continue
        const nx = dist > 1e-6 ? dx / dist : 1
        const ny = dist > 1e-6 ? dy / dist : 0
        // 體型大的人比較推不動
        const wa = a.body.r
        const wb = b.body.r
        const overlap = minDist - dist
        a.body.x -= nx * overlap * (wb / (wa + wb))
        a.body.y -= ny * overlap * (wb / (wa + wb))
        b.body.x += nx * overlap * (wa / (wa + wb))
        b.body.y += ny * overlap * (wa / (wa + wb))
        const ua = Math.max(0, a.body.vx * nx + a.body.vy * ny)
        const ub = Math.max(0, -(b.body.vx * nx + b.body.vy * ny))
        if (ua + ub < 25) continue
        const key = a.index < b.index ? `${a.id}|${b.id}` : `${b.id}|${a.id}`
        if (this.now - (this.pairHitAt.get(key) ?? -99) < BUMP_COOLDOWN) continue
        this.pairHitAt.set(key, this.now)
        // 去掉彼此靠近的分量，再加上擊退
        const ra = a.body.vx * nx + a.body.vy * ny
        if (ra > 0) {
          a.body.vx -= ra * nx
          a.body.vy -= ra * ny
        }
        const rb = b.body.vx * nx + b.body.vy * ny
        if (rb < 0) {
          b.body.vx -= rb * nx
          b.body.vy -= rb * ny
        }
        const toB = (BUMP_BASE + ua * BUMP_GAIN) * this.attack(a.id) * this.defense(b.id)
        const toA = (BUMP_BASE + ub * BUMP_GAIN) * this.attack(b.id) * this.defense(a.id)
        b.body.vx += nx * toB
        b.body.vy += ny * toB
        a.body.vx -= nx * toA
        a.body.vy -= ny * toA
        if (ua >= ub * 0.6) {
          b.lastHitBy = a.id
          b.lastHitAt = this.now
        }
        if (ub >= ua * 0.6) {
          a.lastHitBy = b.id
          a.lastHitAt = this.now
        }
        events.push({
          type: 'bump',
          a: a.id,
          b: b.id,
          impact: ua + ub,
          x: (a.body.x + b.body.x) / 2,
          y: (a.body.y + b.body.y) / 2,
        })
      }
    }
  }

  private checkFalls(events: StarEvent[]) {
    for (const p of this.players) {
      if (!p.onStage) continue
      const d = Math.hypot(p.body.x - CX, p.body.y - CY)
      // 身體中心越過舞台邊緣就掉下去
      if (d <= this.radius) continue
      p.onStage = false
      p.holding = false
      p.respawnLeft = RESPAWN_SEC
      p.falls++
      p.fallX = p.body.x
      p.fallY = p.body.y
      p.fallVx = p.body.vx
      p.fallVy = p.body.vy
      const credited = p.lastHitBy && this.now - p.lastHitAt <= CREDIT_SEC ? p.lastHitBy : null
      const by = credited && this.byId.get(credited)?.onStage ? credited : null
      if (by) this.byId.get(by)!.knockouts++
      events.push({ type: 'fall', playerId: p.id, by, x: p.body.x, y: p.body.y })
      if (this.holder === p.id) {
        if (by) {
          this.holder = by
          events.push({ type: 'steal', playerId: by, from: p.id })
        } else {
          // 自己走下去：聚光燈留在舞台上，落在隨機位置讓大家搶
          this.holder = null
          this.placeSpotRandom(this.radius * 0.6)
          events.push({ type: 'drop', from: p.id, x: this.spotX, y: this.spotY })
        }
      }
      p.body.vx = 0
      p.body.vy = 0
    }
  }

  private updateRespawns(dt: number, events: StarEvent[]) {
    for (const p of this.players) {
      if (p.onStage) continue
      p.respawnLeft -= dt
      if (p.respawnLeft > 0) continue
      // 從掉下去那一側的舞台邊緣回場，面向中央
      const a = Math.atan2(p.fallY - CY, p.fallX - CX)
      const r = this.radius - p.body.r - 12
      p.body.x = CX + Math.cos(a) * r
      p.body.y = CY + Math.sin(a) * r
      p.body.vx = 0
      p.body.vy = 0
      p.facing = a + Math.PI
      p.onStage = true
      p.respawnLeft = 0
      p.guardLeft = SPAWN_GUARD_SEC
      p.lastHitBy = null
      events.push({ type: 'respawn', playerId: p.id })
    }
  }

  private updateSpotlight(dt: number, events: StarEvent[]) {
    if (this.holder === null) {
      let best: StarPlayer | null = null
      let bestD = Infinity
      for (const p of this.players) {
        if (!p.onStage) continue
        const d = Math.hypot(p.body.x - this.spotX, p.body.y - this.spotY)
        if (d <= SPOT_R + p.body.r * 0.5 && d < bestD) {
          best = p
          bestD = d
        }
      }
      if (best) {
        this.holder = best.id
        events.push({ type: 'grab', playerId: best.id })
      }
      return
    }
    const h = this.byId.get(this.holder)
    if (!h || !h.onStage) return
    h.score += dt
    this.spotX = h.body.x
    this.spotY = h.body.y
  }

  /** 玩家斷線：停止前進（聚光燈仍留在他身上，等人來撞） */
  disconnect(id: string) {
    this.setHolding(id, false)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const p of this.players) out[p.id] = roundTenth(p.score)
    return out
  }

  getResult() {
    const details: Record<string, string> = {}
    for (const p of this.players) details[p.id] = `${roundTenth(p.score).toFixed(1)} 秒`
    return { scores: this.scores(), details }
  }
}
