import { createPinia, setActivePinia } from 'pinia'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { catalogById, optionDefault } from '@/catalog'
import { instructionsFor } from '@/sdk/instructions'
import type { GameContext, RosterPlayer } from '@/sdk/types'
import hostStage from '@/components/HostStage.vue?raw'
import snake from './index'
import { getSpawnConfigs, OnlineSnakeLogic } from './logic'

const ID = '300-online-snake'
const gridOption = catalogById[ID].options!.find((o) => o.key === 'gridSize')!
const roster = (n: number): RosterPlayer[] => Array.from({ length: n }, (_, i) => ({
  id: `p${i}`, name: `玩家${i}`, avatar: '', color: 'red', hex: '#ff0000', character: 'bear', emoji: '🐻',
}))

/** 只跑到建立規則資料為止；畫布與 3D 舞台不在這裡測 */
function gridOf(n: number, options?: Record<string, number>): number {
  const game = snake.create({ players: roster(n), options, random: () => 0.5, duration: 90 } as unknown as GameContext) as unknown as {
    initialize(): void
    logic: OnlineSnakeLogic
  }
  try { game.initialize() } catch { /* 沒有舞台，規則資料已建好 */ }
  return game.logic.gridSize
}

beforeAll(() => {
  setActivePinia(createPinia())
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('300 預設地圖依人數', () => {
  it.each([[1, 20], [2, 20], [4, 20], [5, 30], [6, 30], [7, 30], [8, 30]])('%i 人沒選地圖時用 %i 格', (n, size) => {
    expect(gridOf(n)).toBe(size)
    expect(gridOf(n, { mode: 1 })).toBe(size)
    // 設定畫面顯示的預設值與遊戲實際採用的相同
    expect(optionDefault(gridOption, n)).toBe(size)
  })

  it.each([20, 24, 30])('主持人選了 %i 格，任何人數都照選的用', (size) => {
    for (const n of [1, 4, 5, 8]) expect(gridOf(n, { gridSize: size })).toBe(size)
  })

  it('說明文字：未開局說兩種大小，開局後說本局大小', () => {
    expect(snake.instructions.join('')).toMatch(/1～4 人.*20×20.*5 人以上.*30×30/)
    expect(instructionsFor(snake, {}, 4).join('')).toContain('本局地圖 20×20 格')
    expect(instructionsFor(snake, {}, 5).join('')).toContain('本局地圖 30×30 格')
    expect(instructionsFor(snake, { gridSize: 24 }, 8).join('')).toContain('本局地圖 24×24 格')
  })

  it('設定選單用依人數的預設值，不直接用目錄預設', () => {
    expect(hostStage).not.toContain('?? option.default"')
    expect(hostStage).toContain(':player-count="connectedCount"')
  })

  it.each([5, 6, 7, 8])('%i 人在 30 格：出生點左右不貼在一起，食物都在場內空格', (n) => {
    const xs = getSpawnConfigs(30, n).map((s) => s.startX).sort((a, b) => a - b)
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(3)
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const logic = new OnlineSnakeLogic(roster(n).map((p) => ({ id: p.id, name: p.name, color: p.hex })), random, { gridSize: 30 })
    expect(logic.food).toHaveLength(3)
    const body = new Set(logic.getAllSnakes().flatMap((s) => s.body.map((b) => `${b.x},${b.y}`)))
    for (const f of logic.food) {
      expect(Math.min(f.x, f.y)).toBeGreaterThanOrEqual(0)
      expect(Math.max(f.x, f.y)).toBeLessThan(30)
      expect(body.has(`${f.x},${f.y}`)).toBe(false)
    }
  })
})
