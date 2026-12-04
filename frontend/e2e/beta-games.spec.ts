import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createParty, startWithPlaylist } from './helpers'

const catalog = JSON.parse(readFileSync(new URL('../../backend/internal/catalog/games.json', import.meta.url), 'utf8')) as {
  games: { gameId: string; number: number; implementationStatus: string }[]
}
const beta = catalog.games.filter(g => g.implementationStatus === 'in-progress')

test('正式平台自選清單顯示所有測試版並能開局', async ({ browser }) => {
  test.skip(beta.length === 0, '目前沒有待驗收遊戲')
  const party = await createParty(browser, 2, { width: 1280, height: 720 })
  try {
    const { host, players } = party
    await host.getByTestId('open-gallery').click()
    await expect(host.getByTestId('gallery-grid').getByTestId('beta-game-badge')).toHaveCount(beta.length)
    await host.getByTestId('filter-beta').click()
    await expect(host.getByTestId('gallery-grid').getByTestId('beta-game-badge')).toHaveCount(beta.length)
    await expect(host.getByTestId('open-001-mash-sprint')).toHaveCount(0)
    const game = beta[0]
    await host.getByTestId('game-search').fill(String(game.number))
    await host.getByTestId('open-' + game.gameId).click()
    await expect(host.getByTestId('beta-detail-notice')).toBeVisible()
    await host.getByTestId('gallery-done').click()
    await startWithPlaylist(party, [game.gameId])
    await expect(host.getByTestId('beta-round-badge')).toBeVisible()
    await host.getByTestId('begin-round').click()
    await expect(host.getByTestId('countdown')).toBeHidden({ timeout: 25_000 })
    await expect(players[0].getByTestId('controller-prompt')).toBeVisible()
    await expect(host.getByTestId('game-layer').locator('canvas').first()).toBeVisible()
  } finally {
    await Promise.allSettled(party.contexts.map(c => c.close()))
  }
})
