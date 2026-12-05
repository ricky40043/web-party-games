import { expect, test } from '@playwright/test'
import { createParty } from './helpers'
test('search and choose skins from different series', async ({ browser }) => {
  const party = await createParty(browser, 2)
  try {
    for (const [i, id] of ['pikachu', 'hello-kitty'].entries()) {
      const page = party.players[i]
      await page.getByTestId('lobby-character-search').fill(id)
      await page.getByTestId('lobby-character-' + id).click({timeout:20000})
      await page.getByTestId('confirm-character').click({timeout:20000})
      await expect(page.getByTestId('character-preview')).toHaveCount(0)
      await expect(page.getByTestId('lobby-character-' + id)).toHaveAttribute('aria-pressed', 'true')
      await page.reload()
      await expect(page.getByTestId('lobby-character-' + id)).toHaveAttribute('aria-pressed', 'true')
    }
  } finally {
    await Promise.allSettled(party.contexts.map(c => c.close()))
  }
})
