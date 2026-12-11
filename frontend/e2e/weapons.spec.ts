import { expect, test } from '@playwright/test'
import { createParty, startWithPlaylist, type Bot } from './helpers'

// Ranged shots: Naruto-series (ninja) characters throw kunai, everyone else fires a rifle burst.
// Played for real by the game's bots; frames are captured while weapons are out.
test.use({ actionTimeout: 30_000 })
// Whether a ranged shot happens depends on where the bots wander (101 shoots only from range), so allow one retry.
test.describe.configure({ retries: 1 })
const cases = [
  { game: '199-panel-archery', chars: ['naruto', 'drive-vrm-8006885179281925448'], expect: 'kunai' },
  { game: '199-panel-archery', chars: ['drive-teal', 'vroid-vivi'], expect: 'rifle' },
  { game: '101-dragon-raid', chars: ['naruto', 'drive-vrm-8006885179281925448'], expect: 'kunai' },
  { game: '101-dragon-raid', chars: ['drive-teal', 'vroid-vivi'], expect: 'rifle' },
] as const

for (const c of cases) {
  test(`${c.game} ${c.expect}: ${c.chars.join(', ')}`, async ({ browser }, info) => {
    test.setTimeout(240_000)
    const party = await createParty(browser, c.chars.length, { width: 1280, height: 720 }, undefined, c.chars)
    try {
      const { host } = party
      await startWithPlaylist(party, [c.game])
      await host.getByTestId('begin-round').click()
      await expect(host.getByTestId('countdown')).toBeHidden({ timeout: 25_000 })
      const bot = (await import(`./bots/${c.game}.ts`)).default as Bot
      const play = Promise.all(party.players.map((p, i) => bot(p, i, host))).catch(() => {})
      if (c.game === '199-panel-archery') {
        const stage = host.locator('canvas[data-weapon]').first()
        await expect(stage).toHaveAttribute('data-weapon', c.expect, { timeout: 30_000 })
        await expect(stage).toHaveAttribute('data-weapon-shots', /^[1-9]/, { timeout: 90_000 })
      } else {
        const stage = host.locator('canvas[data-weapon-shots]').first()
        await expect(stage).toHaveAttribute('data-weapon-last', c.expect, { timeout: 150_000 })
      }
      for (let i = 0; i < 6; i++) { await host.getByTestId('game-layer').screenshot({ path: info.outputPath(`frame-${i}.png`) }); await host.waitForTimeout(120) }
      void play
    } finally { await Promise.allSettled(party.contexts.map(x => x.close())) }
  })
}
