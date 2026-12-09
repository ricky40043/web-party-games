import { physics, shuffle, teams as teamsSdk } from '@/sdk'

/**
 * 雙軸計程車：兩人一組開一台計程車，一人只管左右（搖桿 x）、一人只管上下（搖桿 y）。
 * 奇數人時最後一組 3 人，第三人負責「喇叭加速」。每組在自己的城市地圖（同一張地圖、同一串乘客）比載客數。
 * 純邏輯，不碰 DOM。地圖座標 MAP_W × MAP_H，主畫面再縮放到各組的面板。
 */

export const MAP_W = 1000
export const MAP_H = 600
export const ROAD = 84
/** 路的中心線（直向路的 x、橫向路的 y） */
export const ROAD_XS = [42, 271, 500, 729, 958]
export const ROAD_YS = [42, 300, 558]

export const TAXI_R = 24
export const ACCEL = 2200
export const MAX_SPEED = 300
export const BOOST_MAX_SPEED = 480
export const BOOST_ACCEL = 3400
export const FRICTION = 5
export const BOOST_DURATION = 1.5
export const BOOST_COOLDOWN = 4
/** 每按一次成功的加速，喇叭手算幾秒的操作時間 */
export const BOOST_CREDIT = 2.5
/** 搖桿軸超過這個值才算「正在操作」 */
export const ACTIVE_AXIS = 0.2
export const PICK_RADIUS = 46
export const POINTS_PER_FARE = 10
/** 只有一組時的挑戰目標（位） */
export const SOLO_TARGET = 6

export type Role = 'x' | 'y' | 'horn'

export interface Spot {
  x: number
  y: number
}

export interface Fare {
  from: Spot
  to: Spot
  emoji: string
}

export interface Cab {
  team: teamsSdk.Team
  body: physics.Body
  /** 目前在第幾位乘客（序列索引） */
  fareIndex: number
  /** 乘客上車了沒 */
  carrying: boolean
  delivered: number
  boostUntil: number
  boostReadyAt: number
  lastDeliverAt: number
  lastPickAt: number
}

export interface StepEvents {
  picks: string[]
  deliveries: string[]
}

/** 建築物（街區）矩形：路與路之間的空地 */
export function blocks(): { x: number; y: number; w: number; h: number }[] {
  const out: { x: number; y: number; w: number; h: number }[] = []
  for (let i = 0; i < ROAD_XS.length - 1; i++) {
    for (let j = 0; j < ROAD_YS.length - 1; j++) {
      const x = ROAD_XS[i] + ROAD / 2
      const y = ROAD_YS[j] + ROAD / 2
      out.push({ x, y, w: ROAD_XS[i + 1] - ROAD / 2 - x, h: ROAD_YS[j + 1] - ROAD / 2 - y })
    }
  }
  return out
}

export const BLOCKS = blocks()

/** 路上的隨機一點（落在某條路的中心線上） */
export function randomSpot(random: () => number): Spot {
  if (random() < 0.5) {
    const y = ROAD_YS[Math.floor(random() * ROAD_YS.length)]
    return { x: Math.round(60 + random() * (MAP_W - 120)), y }
  }
  const x = ROAD_XS[Math.floor(random() * ROAD_XS.length)]
  return { x, y: Math.round(60 + random() * (MAP_H - 120)) }
}

const dist = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y)

const PASSENGERS = ['🧑‍💼', '👵', '🧒', '👩‍🍳', '🧑‍🎓', '👨‍🔧', '👩‍🎤', '🧓', '🧑‍🚀', '👷']

/** 全部組別共用的乘客序列：上車點與目的地夠遠、下一位離上一個目的地也不會太近 */
export function makeFares(count: number, random: () => number): Fare[] {
  const out: Fare[] = []
  let last: Spot = { x: MAP_W / 2, y: MAP_H / 2 }
  for (let i = 0; i < count; i++) {
    let from = randomSpot(random)
    for (let k = 0; k < 20 && (dist(from, last) < 220 || dist(from, last) > 600); k++) from = randomSpot(random)
    let to = randomSpot(random)
    for (let k = 0; k < 30 && dist(from, to) < 380; k++) to = randomSpot(random)
    out.push({ from, to, emoji: PASSENGERS[Math.floor(random() * PASSENGERS.length)] })
    last = to
  }
  return out
}

const STYLE = [
  { id: 'red', name: '紅色車隊', color: '#ff4d6d' },
  { id: 'blue', name: '藍色車隊', color: '#3a86ff' },
  { id: 'green', name: '綠色車隊', color: '#2ec27e' },
  { id: 'yellow', name: '黃色車隊', color: '#f4a100' },
]

/**
 * 兩人一組；奇數人時最後一組 3 人（第三人當喇叭手）。2～3 人就是 1 組對目標挑戰。
 * members[0] 管左右、members[1] 管上下、members[2]（若有）喇叭加速。
 */
export function makeCrews(ids: string[], random: () => number): teamsSdk.Team[] {
  const order = shuffle(ids, random)
  const count = Math.max(1, Math.min(4, Math.floor(order.length / 2)))
  const crews: teamsSdk.Team[] = STYLE.slice(0, count).map((s) => ({ ...s, members: [] }))
  order.forEach((id, i) => {
    const t = Math.min(count - 1, Math.floor(i / 2))
    crews[t].members.push(id)
  })
  return crews
}

/** 把 total 依權重分成整數（最大餘數法），總和一定等於 total */
export function splitInteger(total: number, weights: number[]): number[] {
  if (weights.length === 0) return []
  const sum = weights.reduce((a, b) => a + b, 0)
  const w = sum > 0 ? weights : weights.map(() => 1)
  const s = sum > 0 ? sum : weights.length
  const raw = w.map((v) => (total * v) / s)
  const out = raw.map(Math.floor)
  let left = total - out.reduce((a, b) => a + b, 0)
  const order = raw.map((v, i) => ({ i, frac: v - Math.floor(v) })).sort((a, b) => b.frac - a.frac || a.i - b.i)
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) out[order[k].i]++
  return out
}

/** 圓推出矩形；回傳是否有碰到 */
function pushOutOfRect(b: physics.Body, r: { x: number; y: number; w: number; h: number }) {
  const nx = Math.max(r.x, Math.min(b.x, r.x + r.w))
  const ny = Math.max(r.y, Math.min(b.y, r.y + r.h))
  const dx = b.x - nx
  const dy = b.y - ny
  const d2 = dx * dx + dy * dy
  if (d2 >= b.r * b.r) return false
  const d = Math.sqrt(d2)
  if (d > 1e-6) {
    b.x = nx + (dx / d) * b.r
    b.y = ny + (dy / d) * b.r
    const ux = dx / d
    const uy = dy / d
    const vn = b.vx * ux + b.vy * uy
    if (vn < 0) {
      b.vx -= vn * ux
      b.vy -= vn * uy
    }
  } else {
    // 中心跑進建築裡（理論上不會）：推到最近的邊
    const left = b.x - r.x
    const right = r.x + r.w - b.x
    const top = b.y - r.y
    const bottom = r.y + r.h - b.y
    const m = Math.min(left, right, top, bottom)
    if (m === left) b.x = r.x - b.r
    else if (m === right) b.x = r.x + r.w + b.r
    else if (m === top) b.y = r.y - b.r
    else b.y = r.y + r.h + b.r
    b.vx = 0
    b.vy = 0
  }
  return true
}

export class TaxiLogic {
  readonly crews: teamsSdk.Team[]
  readonly cabs: Cab[]
  readonly fares: Fare[]
  readonly role = new Map<string, Role>()
  readonly crewOf = new Map<string, number>()
  readonly stick = new physics.StickState()
  /** 每人的操作秒數（個人貢獻） */
  readonly activeTime = new Map<string, number>()
  readonly connected = new Set<string>()

  constructor(
    readonly ids: string[],
    readonly duration: number,
    random: () => number,
    readonly fareGoal = SOLO_TARGET,
  ) {
    this.crews = makeCrews(ids, random)
    this.fares = makeFares(60, random)
    const start = { x: ROAD_XS[2], y: ROAD_YS[1] }
    this.cabs = this.crews.map((team, i) => {
      team.members.forEach((id, k) => {
        this.role.set(id, k === 0 ? 'x' : k === 1 ? 'y' : 'horn')
        this.crewOf.set(id, i)
      })
      return {
        team,
        body: { x: start.x, y: start.y, vx: 0, vy: 0, r: TAXI_R },
        fareIndex: 0,
        carrying: false,
        delivered: 0,
        boostUntil: -1,
        boostReadyAt: 0,
        lastDeliverAt: -10,
        lastPickAt: -10,
      }
    })
    for (const id of ids) {
      this.activeTime.set(id, 0)
      this.connected.add(id)
    }
  }

  setStick(id: string, x: number, y: number) {
    this.stick.set(id, x, y)
  }

  onDisconnected(id: string) {
    this.stick.clear(id)
    this.connected.delete(id)
  }

  onReconnected(id: string) {
    this.connected.add(id)
  }

  cabOf(id: string): Cab | undefined {
    const i = this.crewOf.get(id)
    return i === undefined ? undefined : this.cabs[i]
  }

  /**
   * 誰在控制這台車的某個軸。原本負責的人斷線時，由同組其他在線的人接手（避免整台車卡死）。
   */
  axisDriver(cab: Cab, axis: 'x' | 'y'): string | undefined {
    const m = cab.team.members
    const owner = axis === 'x' ? m[0] : m[1]
    if (owner && this.connected.has(owner)) return owner
    return m.find((id) => id !== owner && this.connected.has(id))
  }

  /** 這位玩家目前負責哪些軸（含接手斷線隊友的） */
  axesOf(id: string): ('x' | 'y')[] {
    const cab = this.cabOf(id)
    if (!cab) return []
    return (['x', 'y'] as const).filter((a) => this.axisDriver(cab, a) === id)
  }

  /** 按喇叭加速。2 人組兩個人都能按；3 人組只有喇叭手能按（喇叭手斷線時其他人可按） */
  boost(id: string, now: number): boolean {
    const cab = this.cabOf(id)
    if (!cab) return false
    const m = cab.team.members
    if (m.length >= 3 && this.role.get(id) !== 'horn' && this.connected.has(m[2])) return false
    if (now < cab.boostReadyAt) return false
    cab.boostUntil = now + BOOST_DURATION
    cab.boostReadyAt = now + BOOST_COOLDOWN
    if (m.length >= 3) this.activeTime.set(id, (this.activeTime.get(id) ?? 0) + BOOST_CREDIT)
    return true
  }

  isBoosting(cab: Cab, now: number) {
    return now < cab.boostUntil
  }

  currentFare(cab: Cab): Fare {
    return this.fares[cab.fareIndex % this.fares.length]
  }

  step(dt: number, now: number): StepEvents {
    const ev: StepEvents = { picks: [], deliveries: [] }
    if (dt <= 0) return ev
    for (const cab of this.cabs) {
      const xId = this.axisDriver(cab, 'x')
      const yId = this.axisDriver(cab, 'y')
      const sx = xId ? this.stick.get(xId).x : 0
      const sy = yId ? this.stick.get(yId).y : 0
      if (xId && Math.abs(sx) > ACTIVE_AXIS) this.activeTime.set(xId, (this.activeTime.get(xId) ?? 0) + dt)
      if (yId && Math.abs(sy) > ACTIVE_AXIS) this.activeTime.set(yId, (this.activeTime.get(yId) ?? 0) + dt)

      const boosting = this.isBoosting(cab, now)
      // 兩軸各自獨立（不做單位圓限制），斜走時才能兩人一起全速
      const b = cab.body
      const accel = boosting ? BOOST_ACCEL : ACCEL
      const maxSp = boosting ? BOOST_MAX_SPEED : MAX_SPEED
      b.vx += Math.max(-1, Math.min(1, sx)) * accel * dt
      b.vy += -Math.max(-1, Math.min(1, sy)) * accel * dt
      const f = Math.exp(-FRICTION * dt)
      b.vx *= f
      b.vy *= f
      b.vx = Math.max(-maxSp, Math.min(maxSp, b.vx))
      b.vy = Math.max(-maxSp, Math.min(maxSp, b.vy))
      physics.integrate(b, dt)
      physics.keepInRect(b, 0, 0, MAP_W, MAP_H, 0.2)
      for (const r of BLOCKS) pushOutOfRect(b, r)

      const fare = this.currentFare(cab)
      if (!cab.carrying) {
        if (Math.hypot(b.x - fare.from.x, b.y - fare.from.y) <= PICK_RADIUS) {
          cab.carrying = true
          cab.lastPickAt = now
          ev.picks.push(cab.team.id)
        }
      } else if (Math.hypot(b.x - fare.to.x, b.y - fare.to.y) <= PICK_RADIUS) {
        cab.carrying = false
        cab.delivered++
        cab.fareIndex++
        cab.lastDeliverAt = now
        ev.deliveries.push(cab.team.id)
      }
    }
    return ev
  }

  isOver(now: number) {
    return now >= this.duration
  }

  /** 名次（1 起算，同載客數同名次） */
  rankOf(cab: Cab) {
    return 1 + this.cabs.filter((c) => c.delivered > cab.delivered).length
  }

  /**
   * 個人分數：組的總分（載客數 × 10）依操作時間占比拆成整數，組內總和剛好等於組分數。
   * 沒人操作過就平分。
   */
  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const cab of this.cabs) {
      const m = cab.team.members
      const parts = splitInteger(
        cab.delivered * POINTS_PER_FARE,
        m.map((id) => this.activeTime.get(id) ?? 0),
      )
      m.forEach((id, i) => (out[id] = parts[i]))
    }
    return out
  }

  teamMap() {
    return teamsSdk.teamMap(this.crews)
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    const solo = this.cabs.length === 1
    for (const cab of this.cabs) {
      const total = cab.team.members.reduce((s, id) => s + (this.activeTime.get(id) ?? 0), 0)
      for (const id of cab.team.members) {
        const t = this.activeTime.get(id) ?? 0
        const pct = total > 0 ? Math.round((t / total) * 100) : 0
        const goal = solo ? (cab.delivered >= this.fareGoal ? '・達成目標！' : `・目標 ${this.fareGoal} 位`) : ''
        out[id] = `${cab.team.name} 載客 ${cab.delivered} 位${goal}・操作 ${pct}%`
      }
    }
    return out
  }
}
