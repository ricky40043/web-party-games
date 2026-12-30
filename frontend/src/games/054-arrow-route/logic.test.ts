import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import {
  ArrowRouteLogic,
  BREAK_TIME,
  MAZE_SIZES,
  MAZE_TIME,
  STEP_COOLDOWN_MS,
  TOTAL_TIME,
  WALL,
  generateMaze,
  rankPoints,
  stepFrom,
  type Dir,
  type Maze,
} from './logic'

const DIRS: Dir[] = ['up', 'down', 'left', 'right']

/** 沿最短路徑往出口的方向 */
function bestDir(m: Maze, cell: number): Dir {
  return DIRS.find((d) => {
    const n = stepFrom(m, cell, d)
    return n !== null && m.dist[n] === m.dist[cell] - 1
  })!
}
function wallDir(m: Maze, cell: number): Dir {
  return DIRS.find((d) => stepFrom(m, cell, d) === null)!
}
/** 讓 id 走 steps 步最短路徑（每步間隔 STEP_COOLDOWN_MS），回傳最後的 ms */
function walk(g: ArrowRouteLogic, id: string, steps: number, startMs: number, now: number) {
  let ms = startMs
  for (let i = 0; i < steps; i++) {
    const w = g.walkers.get(id)!
    if (w.finishedMs !== null) break
    g.press(id, bestDir(g.maze, w.cell), ms, now)
    ms += STEP_COOLDOWN_MS
  }
  return ms
}

describe('054 迷宮指路', () => {
  it('產生的迷宮每格都連得到出口、牆是雙向一致的，同種子同迷宮', () => {
    for (let s = 0; s < 20; s++) {
      const m = generateMaze(13, 7, seededRandom(s))
      expect(m.dist.every((d) => Number.isFinite(d))).toBe(true)
      expect(m.dist[m.exit]).toBe(0)
      for (let c = 0; c < m.walls.length; c++) {
        const x = c % m.cols
        const y = Math.floor(c / m.cols)
        if (x === 0) expect(m.walls[c] & WALL.left).toBeTruthy()
        if (y === m.rows - 1) expect(m.walls[c] & WALL.down).toBeTruthy()
        if (x < m.cols - 1) expect(Boolean(m.walls[c] & WALL.right)).toBe(Boolean(m.walls[c + 1] & WALL.left))
      }
    }
    expect(generateMaze(9, 5, seededRandom('r')).walls).toEqual(generateMaze(9, 5, seededRandom('r')).walls)
  })

  it('最短路徑在時限內走得完（以 0.3 秒一步計）', () => {
    for (let s = 0; s < 200; s++) {
      const g = new ArrowRouteLogic(['a'], seededRandom(`s${s}`))
      g.mazes.forEach((m, i) => {
        expect(m.dist[m.start]).toBeLessThanOrEqual(MAZE_SIZES[i].maxLen)
        expect(m.dist[m.start] * (STEP_COOLDOWN_MS / 1000)).toBeLessThan(MAZE_TIME * 0.6)
      })
    }
    expect(TOTAL_TIME).toBe(48)
  })

  it('撞牆不動；0.3 秒內再按不算；未知方向與局外玩家忽略', () => {
    const g = new ArrowRouteLogic(['a'], seededRandom('x'))
    const m = g.maze
    expect(g.press('a', wallDir(m, m.start), 0, 0)).toBe('bump')
    expect(g.walkers.get('a')!.cell).toBe(m.start)
    expect(g.press('a', bestDir(m, m.start), STEP_COOLDOWN_MS - 1, 0.2)).toBe('ignored')
    expect(g.press('a', bestDir(m, m.start), STEP_COOLDOWN_MS, 0.3)).toBe('move')
    expect(m.dist[g.walkers.get('a')!.cell]).toBe(m.dist[m.start] - 1)
    expect(g.press('a', 'jump' as Dir, 5000, 1)).toBe('ignored')
    expect(g.press('ghost', 'up', 5000, 1)).toBe('ignored')
  })

  it('名次分：先到依抵達時間，沒到依剩餘距離，距離相同同名次', () => {
    expect(rankPoints({ a: 0, b: 1, c: 1005, d: 1005, e: 1009 })).toEqual({ a: 100, b: 80, c: 65, d: 65, e: 40 })
    const g = new ArrowRouteLogic(['a', 'b', 'c', 'd'], seededRandom('y'))
    const len = g.maze.dist[g.maze.start]
    walk(g, 'b', len, 0, 1)
    walk(g, 'a', len, 100, 2)
    walk(g, 'c', 2, 0, 2)
    expect(g.walkers.get('b')!.finishedMs).not.toBeNull()
    expect(g.press('b', 'up', 999999, 3)).toBe('ignored') // 到了就不能再動
    expect(g.tick(MAZE_TIME)).toBe('mazeEnd')
    expect(g.history[0]).toEqual({ b: 100, a: 80, c: 65, d: 50 })
  })

  it('全員（在線）到達提早換下一個迷宮；休息後回到起點', () => {
    const g = new ArrowRouteLogic(['a', 'b'], seededRandom('z'))
    g.disconnect('b')
    walk(g, 'a', 999, 0, 1)
    expect(g.tick(3)).toBe('mazeEnd')
    expect(g.phase).toBe('break')
    expect(g.press('a', 'up', 99999, 3.5)).toBe('ignored')
    expect(g.tick(3 + BREAK_TIME - 0.01)).toBeNull()
    expect(g.tick(3 + BREAK_TIME)).toBe('mazeStart')
    expect(g.mazeIdx).toBe(1)
    expect(g.maze.cols).toBe(MAZE_SIZES[1].cols)
    expect(g.walkers.get('a')!.cell).toBe(g.maze.start)
    expect(g.walkers.get('a')!.finishedMs).toBeNull()
  })

  it('3 個迷宮跑完就結束，總分 = 各迷宮名次分加總；同分相同', () => {
    const g = new ArrowRouteLogic(['a', 'b'], seededRandom('w'))
    let t = 0
    for (let k = 0; k < 3; k++) {
      walk(g, 'a', 999, k * 100000, t + 1)
      walk(g, 'b', 999, k * 100000 + 50, t + 1)
      expect(g.tick(t + 2)).toBe(k < 2 ? 'mazeEnd' : 'over')
      t += 2
      if (k < 2) expect(g.tick((t += BREAK_TIME))).toBe('mazeStart')
    }
    expect(g.isOver()).toBe(true)
    expect(g.scores()).toEqual({ a: 300, b: 240 })
    expect(g.details().a).toBe('到達 3/3（100+100+100）')
    expect(g.tick(t + 1)).toBeNull()

    const h = new ArrowRouteLogic(['a', 'b'], seededRandom('w'))
    expect(h.tick(MAZE_TIME)).toBe('mazeEnd')
    expect(h.history[0]).toEqual({ a: 100, b: 100 }) // 都沒動：距離相同同名次
  })

  it('總時間到就結算當下迷宮並結束', () => {
    const g = new ArrowRouteLogic(['a', 'b'], seededRandom('q'), 10)
    walk(g, 'a', 3, 0, 1)
    expect(g.tick(10)).toBe('over')
    expect(g.scores()).toEqual({ a: 100, b: 80 })
    expect(g.details().b).toBe('到達 0/3，沒到的依距離排名給分（80）')
  })

  describe('停止', () => {
    it('停止後主畫面才處理到的移動退回，停止前已走的保留', () => {
      const g = new ArrowRouteLogic(['a'], seededRandom('s'))
      const w = g.walkers.get('a')!
      g.press('a', bestDir(g.maze, w.cell), 1000, 1, 1120) // 停止前就走了
      const seen = w.cell
      g.press('a', bestDir(g.maze, w.cell), 1330, 1.3, 1450)
      g.press('a', bestDir(g.maze, w.cell), 1660, 1.7, 1780)
      expect(w.cell).not.toBe(seen)
      expect(g.stop('a', 1400)).toBe(true) // 玩家停在 1400，那時畫面只走了第一步
      expect(w.cell).toBe(seen)
      expect(g.stop('a', 0)).toBe(false) // 不會一路往回退
      expect(w.cell).toBe(seen)
    })

    it('沒有遲到的移動、撞牆、已到出口、換了迷宮都不受影響；冷卻照舊', () => {
      const g = new ArrowRouteLogic(['a', 'b'], seededRandom('s'))
      const w = g.walkers.get('a')!
      g.press('a', wallDir(g.maze, w.cell), 1000, 1, 1200)
      expect(g.stop('a', 1100)).toBe(false)
      expect(w.cell).toBe(g.maze.start)
      g.press('a', bestDir(g.maze, w.cell), 1400, 1.4, 1600)
      expect(g.stop('a', 1500)).toBe(true)
      expect(g.press('a', bestDir(g.maze, w.cell), 1400 + STEP_COOLDOWN_MS - 1, 1.7)).toBe('ignored')
      walk(g, 'a', 999, 5000, 5)
      expect(g.stop('a', 0)).toBe(false) // 到了就是到了
      expect(w.cell).toBe(g.maze.exit)
      g.press('b', bestDir(g.maze, g.maze.start), 5000, 5, 5200)
      g.tick(MAZE_TIME)
      g.tick(MAZE_TIME + BREAK_TIME)
      expect(g.stop('b', 5100)).toBe(false)
      expect(g.walkers.get('b')!.cell).toBe(g.maze.start)
    })
  })
})
