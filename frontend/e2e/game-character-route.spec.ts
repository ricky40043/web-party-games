import { expect, test } from '@playwright/test'
import { createParty, startWithPlaylist } from './helpers'

// This proves the selected IDs use the approved GLB route in actual gameplay,
// not just the phone preview. Existing reviewed assets are controls, NOT VRoid replacements.
const ids = ['luffy', 'goku']
for (const gameId of ['001-mash-sprint', '295-waterway-scooters']) {
  test('selected GLBs on real gameplay canvas: '+gameId, async ({browser}, info) => {
    const party = await createParty(browser, 2, {width:1280,height:720},
      host => host.addInitScript(() => {
        (globalThis as typeof globalThis & { __partyCharacterAudit?: boolean }).__partyCharacterAudit = true
      }), ids)
    try {
      const {host} = party
      await startWithPlaylist(party, [gameId])
      await host.getByTestId('begin-round').click()
      await expect(host.getByTestId('countdown')).toBeHidden({timeout:25000})
      const canvas = host.getByTestId('game-layer').locator('canvas[data-render-engine="webgl"][data-party-character-audit]').first()
      await expect(canvas).toBeVisible()
      await expect.poll(async () => {
        const data = await canvas.getAttribute('data-party-character-audit')
        return (JSON.parse(data ?? '[]') as {character:string;quality:string}[])
          .filter(a => a.quality==='glb').map(a=>a.character).sort()
      }, {timeout:20000}).toEqual([...ids].sort())
      await host.screenshot({path:info.outputPath('gameplay.png')})
      await info.attach('actor-audit', {body:(await canvas.getAttribute('data-party-character-audit')) ?? '[]',contentType:'application/json'})
    } finally { await Promise.allSettled(party.contexts.map(c=>c.close())) }
  })
}
