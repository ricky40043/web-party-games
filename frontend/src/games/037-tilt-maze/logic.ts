/**
 * 037 傾斜迷宮：純規則與物理，不碰畫面。
 * - 迷宮：COLS×ROWS 的完美迷宮（隨機 DFS 產生，任兩格之間恰有一條路），起點左上、終點右下
 * - 洞：放在「起點到終點的唯一路徑」上，靠向該格封閉的牆，留出可繞過的通道；掉進去回到起點
 * - 彈珠：傾斜 x/y → 加速度，有摩擦；撞牆依法線反彈（速度乘 BOUNCE）
 * - 原始分數：抵達者 = 1000 + 剩餘秒數×10；沒抵達 = 總格數 − 離終點的路徑格數（BFS）
 * 單位：1 = 一格
 */
export const COLS = 8
export const ROWS = 6
export const BALL_R = 0.22
export const HOLE_R = 0.2
export const GOAL_R = 0.32
export const ACCEL = 9 // 傾斜到底時的加速度（格/秒²）
export const FRICTION = 1.3 // 每秒速度衰減係數
export const MAX_SPEED = 7
export const BOUNCE = 0.45
export const FALL_TIME = 0.7 // 掉洞動畫秒數，結束後回到起點
export const FINISH_BONUS = 1000

// 牆的位元
export const N = 1
export const E = 2
export const S = 4
export const Wb = 8
const DIRS = [
  { bit: N, dx: 0, dy: -1, opp: S },
  { bit: E, dx: 1, dy: 0, opp: Wb },
  { bit: S, dx: 0, dy: 1, opp: N },
  { bit: Wb, dx: -1, dy: 0, opp: E },
]

export interface Hole {
  x: number
  y: number
}

export interface Maze {
  cols: number
  rows: number
  /** 每格的牆（位元 N/E/S/W，有設 = 有牆） */
  walls: number[]
  holes: Hole[]
  start: { x: number; y: number }
  goal: { x: number; y: number }
  /** 每格到終點的路徑格數（BFS） */
  dist: number[]
}

const idx = (x: number, y: number, cols: number) => y * cols + x

/** 隨機 DFS（recursive backtracker）產生完美迷宮 */
export function generateWalls(random: () => number, cols = COLS, rows = ROWS): number[] {
  const walls = new Array(cols * rows).fill(N | E | S | Wb)
  const seen = new Array(cols * rows).fill(false)
  const stack: [number, number][] = [[0, 0]]
  seen[0] = true
  while (stack.length) {
    const [x, y] = stack[stack.length - 1]
    const options = DIRS.filter((d) => {
      const nx = x + d.dx
      const ny = y + d.dy
      return nx >= 0 && ny >= 0 && nx < cols && ny < rows && !seen[idx(nx, ny, cols)]
    })
    if (!options.length) {
      stack.pop()
      continue
    }
    const d = options[Math.min(options.length - 1, Math.floor(random() * options.length))]
    const nx = x + d.dx
    const ny = y + d.dy
    walls[idx(x, y, cols)] &= ~d.bit
    walls[idx(nx, ny, cols)] &= ~d.opp
    seen[idx(nx, ny, cols)] = true
    stack.push([nx, ny])
  }
  return walls
}

/** 從 (gx, gy) 出發的 BFS 格數；走不到的格子為 -1 */
export function bfs(walls: number[], cols: number, rows: number, gx: number, gy: number): number[] {
  const dist = new Array(cols * rows).fill(-1)
  dist[idx(gx, gy, cols)] = 0
  const q: [number, number][] = [[gx, gy]]
  for (let h = 0; h < q.length; h++) {
    const [x, y] = q[h]
    for (const d of DIRS) {
      if (walls[idx(x, y, cols)] & d.bit) continue
      const nx = x + d.dx
      const ny = y + d.dy
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue
      if (dist[idx(nx, ny, cols)] >= 0) continue
      dist[idx(nx, ny, cols)] = dist[idx(x, y, cols)] + 1
      q.push([nx, ny])
    }
  }
  return dist
}

/** 起點到終點的路徑（格子座標序列） */
export function solutionPath(m: Pick<Maze, 'walls' | 'cols' | 'rows' | 'dist' | 'start'>): [number, number][] {
  const path: [number, number][] = []
  let x = m.start.x
  let y = m.start.y
  path.push([x, y])
  while (m.dist[idx(x, y, m.cols)] > 0) {
    const here = m.dist[idx(x, y, m.cols)]
    const d = DIRS.find((d) => !(m.walls[idx(x, y, m.cols)] & d.bit) && m.dist[idx(x + d.dx, y + d.dy, m.cols)] === here - 1)
    if (!d) break
    x += d.dx
    y += d.dy
    path.push([x, y])
  }
  return path
}

/** 產生一座迷宮（同一回合所有人共用） */
export function makeMaze(random: () => number, holeCount = 3): Maze {
  const cols = COLS
  const rows = ROWS
  const walls = generateWalls(random, cols, rows)
  const start = { x: 0, y: 0 }
  const goal = { x: cols - 1, y: rows - 1 }
  const dist = bfs(walls, cols, rows, goal.x, goal.y)
  const path = solutionPath({ walls, cols, rows, dist, start })
  // 候選：路徑上（跳過起點附近兩格與終點前一格）至少有一面牆的格子
  const candidates: { x: number; y: number; ox: number; oy: number }[] = []
  for (let k = 2; k < path.length - 1; k++) {
    const [x, y] = path[k]
    const w = walls[idx(x, y, cols)]
    let sx = 0
    let sy = 0
    const closed: typeof DIRS = []
    for (const d of DIRS) {
      if (w & d.bit) closed.push(d)
      else {
        sx += d.dx
        sy += d.dy
      }
    }
    if (!closed.length) continue
    let ox: number
    let oy: number
    if (sx === 0 && sy === 0) {
      // 直線通道：靠向任一面封閉的牆
      const d = closed[Math.floor(random() * closed.length) % closed.length]
      ox = d.dx
      oy = d.dy
    } else {
      // 轉角／岔路：往開口的反方向（封閉的角落）靠
      const len = Math.hypot(sx, sy)
      ox = -sx / len
      oy = -sy / len
    }
    candidates.push({ x, y, ox, oy })
  }
  // 平均分散在路徑上
  const holes: Hole[] = []
  const n = Math.min(holeCount, candidates.length)
  for (let h = 0; h < n; h++) {
    const lo = Math.floor((h * candidates.length) / n)
    const hi = Math.floor(((h + 1) * candidates.length) / n)
    const c = candidates[lo + Math.floor(random() * Math.max(1, hi - lo)) % Math.max(1, hi - lo)]
    const off = 0.27 // 靠牆偏移：洞邊離牆約 0.03，對面留 >2 倍彈珠半徑的通道
    holes.push({ x: c.x + 0.5 + c.ox * off, y: c.y + 0.5 + c.oy * off })
  }
  return { cols, rows, walls, holes, start, goal, dist }
}

export interface Marble {
  x: number
  y: number
  vx: number
  vy: number
  tx: number // 最新的傾斜輸入
  ty: number
  falls: number
  fallingUntil: number | null // 正在掉洞：到這個遊戲時間回到起點
  fallX: number
  fallY: number
  finishedAt: number | null
}

const clamp1 = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.max(-1, Math.min(1, n)) : 0
}

export class TiltMazeLogic {
  marbles = new Map<string, Marble>()

  constructor(
    ids: string[],
    readonly duration: number,
    readonly maze: Maze,
    readonly finishBonus = FINISH_BONUS,
  ) {
    ids.forEach((id) =>
      this.marbles.set(id, {
        x: maze.start.x + 0.5,
        y: maze.start.y + 0.5,
        vx: 0,
        vy: 0,
        tx: 0,
        ty: 0,
        falls: 0,
        fallingUntil: null,
        fallX: 0,
        fallY: 0,
        finishedAt: null,
      }),
    )
  }

  /** 傾斜輸入：x 往右為正，y 往前傾（遠離自己）為正 → 彈珠往畫面上方滾 */
  tilt(id: string, x: unknown, y: unknown) {
    const m = this.marbles.get(id)
    if (!m) return
    m.tx = clamp1(x)
    m.ty = clamp1(y)
  }

  release(id: string) {
    this.tilt(id, 0, 0)
  }

  private wallAt(cx: number, cy: number, bit: number) {
    const { cols, rows, walls } = this.maze
    if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return true
    return (walls[idx(cx, cy, cols)] & bit) !== 0
  }

  /** 格線交點 (i, j) 有沒有牆接上（有就當作一根柱子） */
  private post(i: number, j: number) {
    return this.wallAt(i - 1, j, E) || this.wallAt(i, j, Wb) || this.wallAt(i, j - 1, S) || this.wallAt(i, j, N)
  }

  private collide(m: Marble) {
    const { cols, rows } = this.maze
    m.x = Math.max(BALL_R, Math.min(cols - BALL_R, m.x))
    m.y = Math.max(BALL_R, Math.min(rows - BALL_R, m.y))
    const cx = Math.min(cols - 1, Math.floor(m.x))
    const cy = Math.min(rows - 1, Math.floor(m.y))
    if (this.wallAt(cx, cy, N) && m.y - cy < BALL_R) {
      m.y = cy + BALL_R
      if (m.vy < 0) m.vy = -m.vy * BOUNCE
    }
    if (this.wallAt(cx, cy, S) && cy + 1 - m.y < BALL_R) {
      m.y = cy + 1 - BALL_R
      if (m.vy > 0) m.vy = -m.vy * BOUNCE
    }
    if (this.wallAt(cx, cy, Wb) && m.x - cx < BALL_R) {
      m.x = cx + BALL_R
      if (m.vx < 0) m.vx = -m.vx * BOUNCE
    }
    if (this.wallAt(cx, cy, E) && cx + 1 - m.x < BALL_R) {
      m.x = cx + 1 - BALL_R
      if (m.vx > 0) m.vx = -m.vx * BOUNCE
    }
    // 牆角柱子（經過開口時會擦到旁邊牆的端點）
    for (const [i, j] of [
      [cx, cy],
      [cx + 1, cy],
      [cx, cy + 1],
      [cx + 1, cy + 1],
    ]) {
      const dx = m.x - i
      const dy = m.y - j
      const d = Math.hypot(dx, dy)
      if (d >= BALL_R || d === 0 || !this.post(i, j)) continue
      const nx = dx / d
      const ny = dy / d
      m.x = i + nx * BALL_R
      m.y = j + ny * BALL_R
      const vn = m.vx * nx + m.vy * ny
      if (vn < 0) {
        m.vx -= (1 + BOUNCE) * vn * nx
        m.vy -= (1 + BOUNCE) * vn * ny
      }
    }
  }

  /** 物理前進 dt 秒；回傳這一步發生的事件 */
  step(dt: number, now: number): { fell: string[]; finished: string[] } {
    const fell: string[] = []
    const finished: string[] = []
    if (this.isOver(now)) return { fell, finished }
    const dtc = Math.min(0.1, Math.max(0, dt))
    this.marbles.forEach((m, id) => {
      if (m.finishedAt !== null) return
      if (m.fallingUntil !== null) {
        if (now < m.fallingUntil) return
        m.fallingUntil = null
        m.x = this.maze.start.x + 0.5
        m.y = this.maze.start.y + 0.5
        m.vx = 0
        m.vy = 0
      }
      const sub = Math.max(1, Math.ceil((dtc * MAX_SPEED) / 0.05))
      const h = dtc / sub
      for (let k = 0; k < sub; k++) {
        m.vx += m.tx * ACCEL * h
        m.vy += -m.ty * ACCEL * h
        const damp = Math.exp(-FRICTION * h)
        m.vx *= damp
        m.vy *= damp
        const sp = Math.hypot(m.vx, m.vy)
        if (sp > MAX_SPEED) {
          m.vx *= MAX_SPEED / sp
          m.vy *= MAX_SPEED / sp
        }
        m.x += m.vx * h
        m.y += m.vy * h
        this.collide(m)
        const hole = this.maze.holes.find((o) => Math.hypot(o.x - m.x, o.y - m.y) < HOLE_R)
        if (hole) {
          m.falls += 1
          m.fallingUntil = now + FALL_TIME
          m.fallX = hole.x
          m.fallY = hole.y
          m.vx = 0
          m.vy = 0
          fell.push(id)
          return
        }
        if (Math.hypot(this.maze.goal.x + 0.5 - m.x, this.maze.goal.y + 0.5 - m.y) < GOAL_R) {
          m.finishedAt = now
          finished.push(id)
          return
        }
      }
    })
    return { fell, finished }
  }

  /** 離終點的路徑格數（掉洞中算在起點） */
  distance(id: string): number {
    const m = this.marbles.get(id)
    if (!m) return Infinity
    if (m.finishedAt !== null) return 0
    const { cols, rows } = this.maze
    const x = m.fallingUntil !== null ? this.maze.start.x : Math.min(cols - 1, Math.max(0, Math.floor(m.x)))
    const y = m.fallingUntil !== null ? this.maze.start.y : Math.min(rows - 1, Math.max(0, Math.floor(m.y)))
    return this.maze.dist[idx(x, y, cols)]
  }

  isOver(now: number) {
    if (now >= this.duration) return true
    return [...this.marbles.values()].every((m) => m.finishedAt !== null)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    const total = this.maze.cols * this.maze.rows
    this.marbles.forEach((m, id) => {
      out[id] = m.finishedAt !== null ? this.finishBonus + Math.round((this.duration - m.finishedAt) * 10) : total - this.distance(id)
    })
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.marbles.forEach((m, id) => {
      out[id] = m.finishedAt !== null ? `${m.finishedAt.toFixed(2)} 秒抵達` : `距終點 ${this.distance(id)} 格`
    })
    return out
  }
}
