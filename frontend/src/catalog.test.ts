import { describe, expect, it } from 'vitest'
import { catalog, coreCategories } from './catalog'
import { playableGames } from './games/registry'
import { isRhythmGame } from './sdk/rhythm-clock'
import runtimeSource from './sdk/runtime.ts?raw'

describe('核心玩法分類', () => {
  it('每款目錄遊戲只有一個合法主類別，ID 與編號不重複', () => {
    expect(new Set(coreCategories).size).toBe(coreCategories.length)
    expect(new Set(catalog.map(g => g.gameId)).size).toBe(catalog.length)
    expect(new Set(catalog.map(g => g.number)).size).toBe(catalog.length)
    for (const g of catalog) expect(coreCategories.some(c => c === g.category), g.gameId).toBe(true)
  })
  it('正式與測試版均有遊戲模組，分類加總與可遊玩目錄一致', () => {
    const implemented = catalog.filter(g => g.implementationStatus === 'done' || g.implementationStatus === 'in-progress')
    expect(playableGames.map(g => g.gameId)).toEqual(implemented.map(g => g.gameId))
    for (const status of ['done', 'in-progress']) {
      const count = coreCategories.reduce((sum, c) => sum + playableGames.filter(g => g.category === c && g.implementationStatus === status).length, 0)
      expect(count).toBe(implemented.filter(g => g.implementationStatus === status).length)
    }
  })
  it('不同控制器與對戰形式可歸在同一核心玩法類別', () => {
    const category = (number: number) => catalog.find(g => g.number === number)?.category
    expect(category(5)).toBe('精準操控與瞄準')
    expect(category(29)).toBe('精準操控與瞄準')
    expect(category(15)).toBe('競速與闖關')
    expect(category(83)).toBe('競速與闖關')
    expect(category(253)).toBe('運動與球類')
    expect(category(285)).toBe('玩家攻防、碰撞與追捕')
  })
})

describe('房主進階遊戲設定', () => {
  const entrySources = import.meta.glob('./games/*/index.ts', { query: '?raw', import: 'default', eager: true })

  it('每款可玩的遊戲都有設定，且每個設定都有合法預設值和遊戲入口', () => {
    for (const game of playableGames) {
      const options = game.options ?? []
      expect(options.length, game.gameId).toBeGreaterThan(0)
      expect(new Set(options.map(option => option.key)).size, game.gameId).toBe(options.length)
      const source = String(entrySources[`./games/${game.gameId}/index.ts`])
      for (const option of options) {
        const name = game.gameId + '/' + option.key
        expect(option.label, name).not.toBe('')
        expect(option.values.length, name).toBeGreaterThan(1)
        expect(option.values, name).toEqual([...new Set(option.values)].sort((a, b) => a - b))
        expect(option.values.every(Number.isInteger), name).toBe(true)
        expect(option.values, name).toContain(option.default)
        if (option.key === 'musicTrack') {
          expect(isRhythmGame(game.gameId), name).toBe(true)
          expect(runtimeSource, name).toMatch(/RhythmMusic\.load\([^\n]*this\.ctx\.options\?\.musicTrack\)/)
          continue
        }
        expect(source, name).toMatch(new RegExp(`ctx\\.options\\?\\.${option.key}\\b`))
      }
    }
  })
})
