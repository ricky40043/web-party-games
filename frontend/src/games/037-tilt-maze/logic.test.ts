import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk'
import { BALL_R, bfs, COLS, E, FALL_TIME, FINISH_BONUS, HOLE_R, makeMaze, N, ROWS, S, solutionPath, TiltMazeLogic, Wb, type Maze } from './logic'

/** 一條直線走廊的迷宮（只有一列），方便測物理 */
function corridor(cols = 6): Maze {
  const walls = Array.from({ length: cols }, (_, x) => N | S | (x === 0 ? Wb : 0) | (x === cols - 1 ? E : 0))
  return {
    cols,
    rows: 1,
    walls,
    holes: [],
    start: { x: 0, y: 0 },
    goal: { x: cols - 1, y: 0 },
    dist: bfs(walls, cols, 1, cols - 1, 0),
  }
}

function run(g: TiltMazeLogic, seconds: number, from = 0) {
  let t = from
  for (let k = 0; k < seconds * 60; k++) {
    t += 1 / 60
    g.step(1 / 60, t)
  }
  return t
}

describe('037 傾斜迷宮', () => {
  it('迷宮是完美迷宮：每格都走得到，牆兩側一致，有洞且洞在路徑上', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const m = makeMaze(seededRandom(`r${seed}`))
      expect(m.dist.every((d) => d >= 0)).toBe(true)
      // 完美迷宮：通道數 = 格數 − 1
      let open = 0
      for (let y = 0; y < ROWS; y++)
        for (let x = 0; x < COLS; x++) {
          const w = m.walls[y * COLS + x]
          if (x < COLS - 1) {
            expect(!(w & E)).toBe(!(m.walls[y * COLS + x + 1] & Wb))
            if (!(w & E)) open++
          }
          if (y < ROWS - 1) {
            expect(!(w & S)).toBe(!(m.walls[(y + 1) * COLS + x] & N))
            if (!(w & S)) open++
          }
        }
      expect(open).toBe(COLS * ROWS - 1)
      expect(m.holes.length).toBeGreaterThanOrEqual(2)
      expect(m.holes.length).toBeLessThanOrEqual(3)
      const path = solutionPath(m)
      for (const h of m.holes) {
        const cell = [Math.floor(h.x), Math.floor(h.y)]
        expect(path.some(([x, y]) => x === cell[0] && y === cell[1])).toBe(true)
        // 洞不能把通道堵死：洞邊到對面牆留得下彈珠
        const fx = h.x - cell[0]
        const fy = h.y - cell[1]
        const room = Math.max(fx, 1 - fx, fy, 1 - fy) - HOLE_R
        expect(room).toBeGreaterThan(BALL_R * 2)
      }
    }
  })

  it('同一個種子產生同一座迷宮', () => {
    expect(makeMaze(seededRandom('x'))).toEqual(makeMaze(seededRandom('x')))
  })

  it('向右傾斜會加速往右滾到終點；不傾斜不動', () => {
    const g = new TiltMazeLogic(['a', 'b'], 45, corridor())
    g.tilt('a', 1, 0)
    run(g, 5)
    expect(g.marbles.get('a')!.finishedAt).not.toBeNull()
    expect(g.marbles.get('b')!.x).toBeCloseTo(0.5)
    expect(g.distance('a')).toBe(0)
    expect(g.distance('b')).toBe(5)
  })

  it('撞牆會被擋住並反彈，不會穿牆', () => {
    const g = new TiltMazeLogic(['a'], 45, corridor())
    g.tilt('a', 0, 1) // 往上，上面是牆
    run(g, 2)
    const m = g.marbles.get('a')!
    expect(m.y).toBeGreaterThanOrEqual(BALL_R - 1e-9)
    g.tilt('a', -1, 0) // 往左撞邊界
    run(g, 2)
    expect(m.x).toBeGreaterThanOrEqual(BALL_R - 1e-9)
  })

  it('掉進洞會回到起點並記一次', () => {
    const maze = corridor()
    maze.holes = [{ x: 3.5, y: 0.5 }]
    const g = new TiltMazeLogic(['a'], 45, maze)
    g.tilt('a', 1, 0)
    let fell = false
    let t = 0
    for (let k = 0; k < 300 && !fell; k++) {
      t += 1 / 60
      fell = g.step(1 / 60, t).fell.includes('a')
    }
    expect(fell).toBe(true)
    const m = g.marbles.get('a')!
    expect(m.falls).toBe(1)
    expect(g.distance('a')).toBe(5) // 掉洞中算在起點
    g.release('a')
    run(g, FALL_TIME + 0.1, t)
    expect(m.x).toBeCloseTo(0.5)
    expect(m.fallingUntil).toBeNull()
  })

  it('輸入亂值會被夾住，未知玩家忽略', () => {
    const g = new TiltMazeLogic(['a'], 45, corridor())
    g.tilt('a', 'abc', 99)
    expect(g.marbles.get('a')!.tx).toBe(0)
    expect(g.marbles.get('a')!.ty).toBe(1)
    g.tilt('ghost', 1, 1)
    expect(g.marbles.has('ghost')).toBe(false)
  })

  it('計分：先到的高過晚到的，到達的高過沒到的；沒到的比路徑距離，同距離同分', () => {
    const g = new TiltMazeLogic(['a', 'b', 'c', 'd'], 45, corridor())
    g.marbles.get('a')!.finishedAt = 10
    g.marbles.get('b')!.finishedAt = 20
    g.marbles.get('c')!.x = 2.5
    const s = g.scores()
    expect(s.a).toBe(FINISH_BONUS + 350)
    expect(s.a).toBeGreaterThan(s.b)
    expect(s.b).toBeGreaterThan(s.c)
    expect(s.c).toBeGreaterThan(s.d)
    expect(s.c).toBe(6 - 3)
    const h = new TiltMazeLogic(['a', 'b'], 45, corridor())
    expect(h.scores().a).toBe(h.scores().b)
    expect(g.details().a).toContain('秒抵達')
    expect(g.details().c).toBe('距終點 3 格')
  })

  it('時間到或全員抵達就結束，結束後不再移動', () => {
    const g = new TiltMazeLogic(['a', 'b'], 45, corridor())
    expect(g.isOver(10)).toBe(false)
    expect(g.isOver(45)).toBe(true)
    g.tilt('a', 1, 0)
    g.step(0.1, 45)
    expect(g.marbles.get('a')!.vx).toBe(0)
    g.marbles.get('a')!.finishedAt = 3
    g.marbles.get('b')!.finishedAt = 4
    expect(g.isOver(5)).toBe(true)
  })

  it('真的迷宮：沿著解答路徑導引彈珠可以抵達終點', () => {
    const maze = makeMaze(seededRandom('solve'))
    maze.holes = []
    const g = new TiltMazeLogic(['a'], 999, maze)
    const path = solutionPath(maze)
    const m = g.marbles.get('a')!
    let t = 0
    for (let k = 0; k < 60 * 120 && m.finishedAt === null; k++) {
      // 找目前所在格在路徑上的下一格，往那格中心傾斜（簡單 PD 控制）
      const cx = Math.floor(m.x)
      const cy = Math.floor(m.y)
      const at = path.findIndex(([x, y]) => x === cx && y === cy)
      const [nx, ny] = path[Math.min(path.length - 1, at + 1)]
      const dx = nx + 0.5 - m.x - m.vx * 0.35
      const dy = ny + 0.5 - m.y - m.vy * 0.35
      g.tilt('a', Math.max(-1, Math.min(1, dx * 2)), Math.max(-1, Math.min(1, -dy * 2)))
      t += 1 / 60
      g.step(1 / 60, t)
    }
    expect(m.finishedAt).not.toBeNull()
  })
})
