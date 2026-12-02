import { describe, expect, it } from 'vitest'
import { playableGames } from '@/games/registry'
import { categoryTheme, coverUrl, gameMedia, previewUrl } from './media'
import data from './gameMedia.json'

describe('gameMedia.json', () => {
  it('每款可玩的遊戲都有媒體資料（新增遊戲後要跑 node scripts/gen-game-media.mjs）', () => {
    const missing = playableGames.filter((g) => !(g.gameId in data)).map((g) => g.gameId)
    expect(missing).toEqual([])
  })

  it('有預覽的遊戲一定也有封面（影片的 poster 用封面）', () => {
    for (const [id, m] of Object.entries(data)) if (m.preview) expect(m.cover, id).toBe(true)
  })

  it('沒有檔案就不給網址，避免 404', () => {
    const id = Object.keys(data).find((k) => !gameMedia(k).cover)
    if (id) {
      expect(coverUrl(id)).toBeNull()
      expect(previewUrl(id)).toBeNull()
    }
  })

  it('每個分類都有封面配色', () => {
    for (const g of playableGames) expect(categoryTheme[g.category], g.category).toBeDefined()
  })
})

describe('目錄欄位', () => {
  it('每款都有合法的難度（選遊戲畫面要顯示）', async () => {
    const { catalog, difficultyLabel } = await import('@/catalog')
    const bad = catalog.filter((g) => !(g.difficulty in difficultyLabel)).map((g) => g.gameId)
    expect(bad).toEqual([])
  })
})
