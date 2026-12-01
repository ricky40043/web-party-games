import { describe, expect, it } from 'vitest'
import { catalog } from '@/catalog'
import { hasModule, loadGame } from './registry'

/** 目錄與實作的一致性：done 一定要有模組、模組的控制器要跟目錄一樣、介面要齊全 */
describe('game registry', () => {
  it('112 款目錄', () => {
    expect(catalog).toHaveLength(112)
  })

  const done = catalog.filter((g) => g.implementationStatus === 'done')

  it.each(done.map((g) => [g.gameId]))('%s 已完成就必須有實作模組', (id) => {
    expect(hasModule(id)).toBe(true)
  })

  it.each(done.map((g) => [g.gameId]))('%s 的定義與目錄一致', async (id) => {
    const game = await loadGame(id)
    expect(game.gameId).toBe(id)
    expect(game.controller.type).toBe(game.meta.controllerType)
    expect(game.instructions.length).toBeGreaterThanOrEqual(2)
    expect(game.thumbnail).toBeTruthy()
    expect(typeof game.create).toBe('function')
  })
})
