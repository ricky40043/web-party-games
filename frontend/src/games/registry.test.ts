import { describe, expect, it } from 'vitest'
import { catalog } from '@/catalog'
import { hasModule, loadGame, playableGames, stableGames } from './registry'

/** 目錄與實作的一致性：done 一定要有模組、模組的控制器要跟目錄一樣、介面要齊全 */
describe('game registry', () => {
  it('保留原有 112 款並允許擴充，編號及 ID 唯一', () => {
    expect(catalog.length).toBeGreaterThanOrEqual(112)
    expect(new Set(catalog.map(g => g.gameId)).size).toBe(catalog.length)
    expect(catalog.map(g => g.number)).toEqual(catalog.map((_, i) => i + 1))
    expect(playableGames.map(g => g.gameId)).toEqual(catalog.filter(g => g.implementationStatus === 'done' || g.implementationStatus === 'in-progress').map(g => g.gameId))
    expect(stableGames.map(g => g.gameId)).toEqual(catalog.filter(g => g.implementationStatus === 'done').map(g => g.gameId))
    expect(playableGames.every(g => hasModule(g.gameId))).toBe(true)
  })

  const done = catalog.filter((g) => g.implementationStatus === 'done')
  const implemented = catalog.filter(g => g.implementationStatus !== 'planned')

  it.each(done.map((g) => [g.gameId]))('%s 已完成就必須有實作模組', (id) => {
    expect(hasModule(id)).toBe(true)
  })

  it.each(implemented.map((g) => [g.gameId]))('%s 的定義與目錄一致', async (id) => {
    const game = await loadGame(id)
    expect(game.gameId).toBe(id)
    expect(game.controller.type).toBe(game.meta.controllerType)
    expect(game.instructions.length).toBeGreaterThanOrEqual(2)
    expect(game.thumbnail).toBeTruthy()
    expect(typeof game.create).toBe('function')
  })
})
