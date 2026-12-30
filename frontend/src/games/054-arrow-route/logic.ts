/**
 * 054 迷宮指路：純規則，不碰畫面。
 * - 3 個程式產生的迷宮（深度優先挖洞＝一定有路，再拆掉少量牆做出捷徑），全員從左上角出發、走到右下角出口
 * - 每按一次走一格；撞牆不動。任何一次有效按鍵後 STEP_COOLDOWN_MS 內再按都不算（防亂按）
 * - 每個迷宮 MAZE_TIME 秒，在線玩家全到就提早結束；迷宮之間休息 BREAK_TIME 秒
 * - 每個迷宮依名次給分 100/80/65/50/40/30/20/10：先到的依抵達時間，沒到的依剩餘 BFS 距離排在後面（距離相同同名次）
 * - 原始分數 = 各迷宮名次分加總
 */
export const MAZE_TIME = 15
export const BREAK_TIME = 1.5
export const STEP_COOLDOWN_MS = 300
export const RANK_POINTS = [100, 80, 65, 50, 40, 30, 20, 10]
/** maxLen：起點到出口的最短步數上限（超過就重挖，確保 15 秒內走得完） */
export const MAZE_SIZES: { cols: number; rows: number; maxLen: number }[] = [
  { cols: 9, rows: 5, maxLen: 18 },
  { cols: 11, rows: 6, maxLen: 23 },
  { cols: 13, rows: 7, maxLen: 28 },
]
/** 總時長 = 3 × 15 + 2 × 1.5 = 48 秒 */
export const TOTAL_TIME = MAZE_SIZES.length * MAZE_TIME + (MAZE_SIZES.length - 1) * BREAK_TIME

export type Dir = 'up' | 'down' | 'left' | 'right'
export const WALL: Record<Dir, number> = { up: 1, right: 2, down: 4, left: 8 }
const DELTA: Record<Dir, [number, number]> = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] }
const OPP: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' }
const DIRS: Dir[] = ['up', 'right', 'down', 'left']

export interface Maze {
  cols: number
  rows: number
  /** 每格的牆（WALL 位元，1 = 有牆） */
  walls: number[]
  start: number
  exit: number
  /** 每格到出口的最短步數 */
  dist: number[]
}

export function idx(m: { cols: number }, x: number, y: number) {
  return y * m.cols + x
}

/** 從 cell 往 dir 走一格；撞牆回傳 null */
export function stepFrom(m: Maze, cell: number, dir: Dir): number | null {
  if (m.walls[cell] & WALL[dir]) return null
  const x = (cell % m.cols) + DELTA[dir][0]
  const y = Math.floor(cell / m.cols) + DELTA[dir][1]
  if (x < 0 || y < 0 || x >= m.cols || y >= m.rows) return null
  return idx(m, x, y)
}

export function bfs(m: Omit<Maze, 'dist'>, from: number): number[] {
  const dist = new Array(m.cols * m.rows).fill(Infinity)
  dist[from] = 0
  const q = [from]
  for (let h = 0; h < q.length; h++) {
    const c = q[h]
    for (const d of DIRS) {
      const n = stepFrom(m as Maze, c, d)
      if (n !== null && dist[n] === Infinity) {
        dist[n] = dist[c] + 1
        q.push(n)
      }
    }
  }
  return dist
}

/** 深度優先挖出完美迷宮（每格都連通），再隨機拆掉 braid 比例的內牆做捷徑 */
export function generateMaze(cols: number, rows: number, random: () => number, braid = 0.12): Maze {
  const n = cols * rows
  const walls = new Array(n).fill(15)
  const seen = new Array(n).fill(false)
  const open = (c: number, d: Dir) => {
    const nb = stepIgnoringWalls(cols, rows, c, d)!
    walls[c] &= ~WALL[d]
    walls[nb] &= ~WALL[OPP[d]]
  }
  const stack = [0]
  seen[0] = true
  while (stack.length) {
    const c = stack[stack.length - 1]
    const options = DIRS.filter((d) => {
      const nb = stepIgnoringWalls(cols, rows, c, d)
      return nb !== null && !seen[nb]
    })
    if (!options.length) {
      stack.pop()
      continue
    }
    const d = options[Math.floor(random() * options.length)]
    const nb = stepIgnoringWalls(cols, rows, c, d)!
    open(c, d)
    seen[nb] = true
    stack.push(nb)
  }
  // 拆掉部分內牆，讓迷宮有不只一條路
  for (let c = 0; c < n; c++) {
    for (const d of ['right', 'down'] as Dir[]) {
      if (walls[c] & WALL[d] && stepIgnoringWalls(cols, rows, c, d) !== null && random() < braid) open(c, d)
    }
  }
  const base = { cols, rows, walls, start: 0, exit: n - 1 }
  return { ...base, dist: bfs(base, n - 1) }
}

/** 挖到最短路徑不超過 maxLen 的迷宮（最多試 60 次，取最短的那個） */
export function boundedMaze(cols: number, rows: number, maxLen: number, random: () => number): Maze {
  let best = generateMaze(cols, rows, random)
  for (let i = 0; i < 60 && best.dist[best.start] > maxLen; i++) {
    const m = generateMaze(cols, rows, random)
    if (m.dist[m.start] < best.dist[best.start]) best = m
  }
  return best
}

function stepIgnoringWalls(cols: number, rows: number, cell: number, d: Dir): number | null {
  const x = (cell % cols) + DELTA[d][0]
  const y = Math.floor(cell / cols) + DELTA[d][1]
  if (x < 0 || y < 0 || x >= cols || y >= rows) return null
  return y * cols + x
}

/** 依排序鍵給名次分（鍵越小越好，相同鍵同名次） */
export function rankPoints(keys: Record<string, number>): Record<string, number> {
  const ids = Object.keys(keys)
  const out: Record<string, number> = {}
  for (const id of ids) {
    const better = ids.filter((o) => keys[o] < keys[id]).length
    out[id] = RANK_POINTS[better] ?? 0
  }
  return out
}

export type PressResult = 'ignored' | 'bump' | 'move' | 'finish'
export type TickEvent = 'mazeEnd' | 'mazeStart' | 'over' | null

export interface Walker {
  cell: number
  lastPressMs: number
  /** 抵達時間（輸入的伺服器時鐘 ms）；null = 還沒到 */
  finishedMs: number | null
  finishOrder: number | null
  /** 走過的每一步：從哪格出發、主畫面何時處理到（ms） */
  trail: { from: number; handledMs: number }[]
}

export class ArrowRouteLogic {
  mazes: Maze[]
  mazeIdx = 0
  phase: 'play' | 'break' | 'over' = 'play'
  phaseStart = 0
  walkers = new Map<string, Walker>()
  totals = new Map<string, number>()
  /** 每個迷宮的名次分 */
  history: Record<string, number>[] = []
  connected: Set<string>
  /** 每人到達出口的迷宮數 */
  reached = new Map<string, number>()
  private finishCount = 0

  constructor(
    readonly ids: string[],
    random: () => number,
    readonly duration = TOTAL_TIME,
    readonly mazeSeconds = MAZE_TIME,
  ) {
    this.mazes = MAZE_SIZES.map((s) => boundedMaze(s.cols, s.rows, s.maxLen, random))
    this.connected = new Set(ids)
    ids.forEach((id) => this.totals.set(id, 0))
    this.resetWalkers()
  }

  get maze() {
    return this.mazes[this.mazeIdx]
  }

  private resetWalkers() {
    this.finishCount = 0
    this.ids.forEach((id) => this.walkers.set(id, { cell: this.maze.start, lastPressMs: -Infinity, finishedMs: null, finishOrder: null, trail: [] }))
  }

  /** 本階段（迷宮或休息）剩餘秒數 */
  remaining(now: number) {
    const len = this.phase === 'play' ? this.mazeSeconds : this.phase === 'break' ? BREAK_TIME : 0
    return Math.max(0, len - (now - this.phaseStart))
  }

  /** atMs：玩家按下的時間；handledMs：主畫面處理到的時間（同一個時鐘） */
  press(id: string, dir: Dir, atMs: number, now: number, handledMs = atMs): PressResult {
    const w = this.walkers.get(id)
    if (!w || this.phase !== 'play' || now >= this.duration || w.finishedMs !== null) return 'ignored'
    if (!(dir in WALL)) return 'ignored'
    if (atMs - w.lastPressMs < STEP_COOLDOWN_MS) return 'ignored'
    w.lastPressMs = atMs
    const next = stepFrom(this.maze, w.cell, dir)
    if (next === null) return 'bump'
    w.trail.push({ from: w.cell, handledMs })
    w.cell = next
    if (next === this.maze.exit) {
      w.finishedMs = atMs
      w.finishOrder = ++this.finishCount
      return 'finish'
    }
    return 'move'
  }

  /**
   * 玩家在 atMs 按了停止：那一刻主畫面還沒處理到的舊移動不算，退回玩家停下時看到的那格。
   * 已抵達出口的不退；冷卻照舊，停止不能換到更快的下一步。
   */
  stop(id: string, atMs: number): boolean {
    const w = this.walkers.get(id)
    if (!w || this.phase !== 'play' || w.finishedMs !== null) return false
    const late = w.trail.find((s) => s.handledMs > atMs)
    w.trail = []
    if (!late) return false
    w.cell = late.from
    return true
  }

  /** 每幀呼叫：時間到／全員到達就結算這個迷宮，休息完開始下一個 */
  tick(now: number): TickEvent {
    if (this.phase === 'over') return null
    if (now >= this.duration) {
      if (this.phase === 'play') this.scoreMaze()
      this.phase = 'over'
      return 'over'
    }
    if (this.phase === 'play') {
      const allIn = this.ids.filter((id) => this.connected.has(id)).every((id) => this.walkers.get(id)!.finishedMs !== null)
      if (now - this.phaseStart >= this.mazeSeconds || allIn) {
        this.scoreMaze()
        if (this.mazeIdx >= this.mazes.length - 1) {
          this.phase = 'over'
          return 'over'
        }
        this.phase = 'break'
        this.phaseStart = now
        return 'mazeEnd'
      }
      return null
    }
    if (now - this.phaseStart >= BREAK_TIME) {
      this.mazeIdx += 1
      this.resetWalkers()
      this.phase = 'play'
      this.phaseStart = now
      return 'mazeStart'
    }
    return null
  }

  /** 排序鍵：抵達者依抵達時間（同一毫秒同名次），沒到的排在所有抵達者之後、依剩餘距離 */
  private scoreMaze() {
    const keys: Record<string, number> = {}
    const times = [...this.walkers.values()].filter((w) => w.finishedMs !== null).map((w) => w.finishedMs!)
    this.walkers.forEach((w, id) => {
      if (w.finishedMs !== null) {
        keys[id] = times.filter((t) => t < w.finishedMs!).length
        this.reached.set(id, (this.reached.get(id) ?? 0) + 1)
      } else keys[id] = 1000 + this.maze.dist[w.cell]
    })
    const pts = rankPoints(keys)
    this.history.push(pts)
    for (const id of this.ids) this.totals.set(id, (this.totals.get(id) ?? 0) + pts[id])
  }

  isOver() {
    return this.phase === 'over'
  }

  disconnect(id: string) {
    this.connected.delete(id)
  }

  reconnect(id: string) {
    if (this.totals.has(id)) this.connected.add(id)
  }

  scores(): Record<string, number> {
    return Object.fromEntries(this.totals)
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    for (const id of this.ids) {
      const points = this.history.map((h) => h[id]).join('+') || 0
      const reached = this.reached.get(id) ?? 0
      // 沒走到出口也有分：依離出口多近排名次給分
      out[id] = reached === this.mazes.length ? `到達 ${reached}/${this.mazes.length}（${points}）` : `到達 ${reached}/${this.mazes.length}，沒到的依距離排名給分（${points}）`
    }
    return out
  }
}
