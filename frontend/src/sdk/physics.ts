/**
 * 共用的 2D 俯視物理小工具（P2 移動／碰撞類遊戲用）。純函式、不碰 DOM，主畫面 1920×1080 座標。
 * 不追求真實物理，追求「好玩、穩定、2～8 人互推不會穿透」。
 */

export interface Vec {
  x: number
  y: number
}

export interface Body {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  /** 質量，互撞時決定誰被推得遠；預設 1 */
  m?: number
}

export const len = (x: number, y: number) => Math.hypot(x, y)

/** 把搖桿值（可能超出圓）限制在單位圓內 */
export function clampStick(x: number, y: number): Vec {
  const l = Math.hypot(x, y)
  return l > 1 ? { x: x / l, y: y / l } : { x, y }
}

/**
 * 依搖桿推進一個物體：加速度朝搖桿方向，帶摩擦與最高速。
 * 搖桿 y 往上為正，畫面 y 往下為正，這裡會翻轉。
 */
export function steer(b: Body, stickX: number, stickY: number, dt: number, accel = 2600, maxSpeed = 520, friction = 6) {
  const s = clampStick(stickX, stickY)
  b.vx += s.x * accel * dt
  b.vy += -s.y * accel * dt
  const f = Math.exp(-friction * dt)
  b.vx *= f
  b.vy *= f
  const sp = Math.hypot(b.vx, b.vy)
  if (sp > maxSpeed) {
    b.vx = (b.vx / sp) * maxSpeed
    b.vy = (b.vy / sp) * maxSpeed
  }
}

export function integrate(b: Body, dt: number) {
  b.x += b.vx * dt
  b.y += b.vy * dt
}

/** 限制在矩形內，撞牆時速度依 bounce 反彈 */
export function keepInRect(b: Body, left: number, top: number, right: number, bottom: number, bounce = 0.4) {
  if (b.x - b.r < left) {
    b.x = left + b.r
    b.vx = Math.abs(b.vx) * bounce
  } else if (b.x + b.r > right) {
    b.x = right - b.r
    b.vx = -Math.abs(b.vx) * bounce
  }
  if (b.y - b.r < top) {
    b.y = top + b.r
    b.vy = Math.abs(b.vy) * bounce
  } else if (b.y + b.r > bottom) {
    b.y = bottom - b.r
    b.vy = -Math.abs(b.vy) * bounce
  }
}

/**
 * 兩個圓互撞：分開重疊部分（依質量分配），並交換法向速度（restitution 0..1）。
 * 回傳是否有碰撞與衝擊速度（可用來判斷「撞得多大力」）。
 */
export function collide(a: Body, b: Body, restitution = 0.8): { hit: boolean; impact: number } {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const dist = Math.hypot(dx, dy)
  const minDist = a.r + b.r
  if (dist >= minDist) return { hit: false, impact: 0 }
  const nx = dist > 1e-6 ? dx / dist : 1
  const ny = dist > 1e-6 ? dy / dist : 0
  const ma = a.m ?? 1
  const mb = b.m ?? 1
  const overlap = minDist - dist
  a.x -= nx * overlap * (mb / (ma + mb))
  a.y -= ny * overlap * (mb / (ma + mb))
  b.x += nx * overlap * (ma / (ma + mb))
  b.y += ny * overlap * (ma / (ma + mb))
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
  if (rel >= 0) return { hit: true, impact: 0 } // 已經在分開
  const j = (-(1 + restitution) * rel) / (1 / ma + 1 / mb)
  a.vx -= (j / ma) * nx
  a.vy -= (j / ma) * ny
  b.vx += (j / mb) * nx
  b.vy += (j / mb) * ny
  return { hit: true, impact: -rel }
}

/** 所有物體兩兩碰撞（n ≤ 8，O(n²) 足夠） */
export function collideAll(bodies: Body[], restitution = 0.8, onHit?: (a: number, b: number, impact: number) => void) {
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const r = collide(bodies[i], bodies[j], restitution)
      if (r.hit && onHit) onHit(i, j, r.impact)
    }
  }
}

export function circleHitsRect(cx: number, cy: number, r: number, x: number, y: number, w: number, h: number) {
  const nx = Math.max(x, Math.min(cx, x + w))
  const ny = Math.max(y, Math.min(cy, y + h))
  return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r
}

export function circlesOverlap(ax: number, ay: number, ar: number, bx: number, by: number, br: number) {
  return (ax - bx) ** 2 + (ay - by) ** 2 < (ar + br) ** 2
}

/**
 * 依人數在圓周上排出生點（2～8 人都均勻），起跑公平
 */
export function spawnRing(n: number, cx: number, cy: number, radius: number, startAngle = -Math.PI / 2): Vec[] {
  return Array.from({ length: n }, (_, i) => {
    const a = startAngle + (i / n) * Math.PI * 2
    return { x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius }
  })
}

/**
 * 連續輸入狀態表：記每位玩家最新的搖桿值，斷線時歸零。
 * 控制器放開時會立刻送 0，非零時每 250ms 重送心跳，所以「以最近一筆為準」即可。
 */
export class StickState {
  private map = new Map<string, Vec>()
  set(id: string, x: number, y: number) {
    this.map.set(id, clampStick(Number(x) || 0, Number(y) || 0))
  }
  get(id: string): Vec {
    return this.map.get(id) ?? { x: 0, y: 0 }
  }
  clear(id: string) {
    this.map.delete(id)
  }
}

/**
 * 用 SDK 的遊戲時間補齊掉幀，保留各遊戲原本的單步上限與事件順序。
 * 暫停不推進遊戲時間。若已結束或步進沒有進展，立即停止補算。
 */
export function stepToTime<E>(
  logic: { now: number; ended: boolean; step(dt: number): E[] },
  now: number,
  maxStep: number,
  previousFrame: number,
): E[] {
  // 背景分頁可能數分鐘沒有 rAF。每幀最多推進兩秒，足以涵蓋低幀率；
  // 恢復後以最多六倍速度追上遊戲時鐘，避免每個 16ms 的畫面都重播兩秒。
  // 不重設 SDK 時鐘，也不延長伺服器的截止時間。
  const budget = Math.min(2, Math.max(0, now - previousFrame) * 6)
  const target = Math.min(now, logic.now + budget)
  const events: E[] = []
  while (!logic.ended && target - logic.now > 1e-9) {
    const before = logic.now
    events.push(...logic.step(Math.min(target - before, maxStep)))
    if (logic.now <= before) break
  }
  return events
}
