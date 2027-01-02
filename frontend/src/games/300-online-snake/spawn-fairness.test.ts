import { describe, expect, it } from 'vitest'
import { buildInitialBody, getSpawnConfigs, OnlineSnakeLogic, type SnakePlayerInit } from './logic'

/** 可重現的亂數，讓食物位置與反彈方向每次都一樣 */
const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0
  return seed / 0x100000000
}
const players = (n: number): SnakePlayerInit[] =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `玩家${i + 1}`, color: '#22c55e' }))

const SAFE_SEC = 4
const GRIDS = [20, 24, 30, 40]
const COUNTS = Array.from({ length: 15 }, (_, i) => i + 2)

/** 全員不操作，回傳每人第一次出局的時間與原因 */
function idleRun(n: number, gridSize: number, wallDeath: boolean, seed: number, food = true) {
  const logic = new OnlineSnakeLogic(players(n), seeded(seed), { gridSize, wallDeath, duration: 60 })
  const deaths = new Map<string, { at: number; cause: string }>()
  for (let tick = 1; tick <= Math.round(SAFE_SEC / logic.tickSec); tick++) {
    if (!food) logic.food = []
    logic.now = tick * logic.tickSec
    logic.stepTick()
    for (const s of logic.getAllSnakes()) {
      if (!s.alive && !deaths.has(s.playerId)) deaths.set(s.playerId, { at: tick, cause: s.deathCause?.type ?? '?' })
    }
  }
  return deaths
}

describe('300 開場出生點公平性（全員不操作）', () => {
  for (const gridSize of GRIDS) {
    it(`${gridSize}×${gridSize} 撞牆即死：2～16 人不會互撞，每人撞牆前的時間相同`, () => {
      for (const n of COUNTS) for (let seed = 1; seed <= 5; seed++) {
        const deaths = idleRun(n, gridSize, true, seed)
        const label = `${n} 人 seed ${seed}`
        expect([...deaths].filter(([, d]) => d.cause !== 'wall'), label).toEqual([])
        const times = players(n).map((p) => deaths.get(p.id)?.at ?? Infinity)
        expect(new Set(times).size, `${label}：${times}`).toBe(1)
        expect(times[0], label).toBeGreaterThanOrEqual(gridSize - 3)
      }
    })

    it(`${gridSize}×${gridSize} 撞牆反彈：2～16 人 ${SAFE_SEC} 秒內沒有人出局`, () => {
      for (const n of COUNTS) for (let seed = 1; seed <= 20; seed++) {
        // 正式局最多 8 人，照常吃食物；更多人時前後只隔 1 格，另外排除「吃到食物變長」的影響
        expect([...idleRun(n, gridSize, false, seed, n <= 8)], `${n} 人 seed ${seed}`).toEqual([])
      }
    })

    it(`${gridSize}×${gridSize} 出生身體都在場內且互不重疊`, () => {
      for (const wallDeath of [true, false]) for (const n of COUNTS) {
        const cells = getSpawnConfigs(gridSize, n, wallDeath).slice(0, n)
          .flatMap((s) => buildInitialBody(s.startX, s.startY, s.dir))
        expect(cells).toHaveLength(n * 3)
        expect(new Set(cells.map((c) => `${c.x},${c.y}`)).size, `${n} 人`).toBe(n * 3)
        for (const c of cells) expect(Math.min(c.x, c.y) >= 0 && Math.max(c.x, c.y) < gridSize).toBe(true)
      }
    })
  }
})
