import { expect, test, type Page } from '@playwright/test'
import { createParty, startWithPlaylist } from './helpers'

// Real gameplay proof that GLB characters are driven by the shared mocap motion layer:
// the canvas audit must report a retargeted clip for every GLB actor, under the game's
// motion profile, while the round runs. Frames are captured as a sequence (not a still).
// Software-rendered (SwiftShader) hosts can stall the main thread for seconds while the 3D lobby loads.
test.use({ actionTimeout: 30_000 })
const ids = ['broadside-100', 'vroid-vivi']
const games = (process.env.MOTION_GAMES ?? '001-mash-sprint,026-jump-rope,101-dragon-raid,005-hammer-nails,029-dart-throw,018-beat-drummer,071-bumper-cars').split(',')

type Audit = { character: string; quality: string; action?: string; motion?: { action: string | null; clip: string | null; profile: string | null } | null; motionFallback?: string | null }
async function audits(host: Page): Promise<Audit[]> {
  const canvases = host.getByTestId('game-layer').locator('canvas[data-party-character-audit]')
  const out: Audit[] = []
  for (const c of await canvases.all()) out.push(...JSON.parse((await c.getAttribute('data-party-character-audit')) ?? '[]'))
  return out
}
async function pressAnything(p: Page) {
  const btn = p.locator('[data-testid^="btn-"], [data-testid="practice-main-button"], [data-testid="main-button"]').first()
  if (await btn.count()) await btn.tap({ timeout: 1000 }).catch(() => {})
}

for (const gameId of games) {
  test('mocap motion drives GLB characters in real gameplay: ' + gameId, async ({ browser }, info) => {
    const party = await createParty(browser, ids.length, { width: 1280, height: 720 },
      host => host.addInitScript(() => { (globalThis as typeof globalThis & { __partyCharacterAudit?: boolean }).__partyCharacterAudit = true }), ids)
    try {
      const { host } = party
      await startWithPlaylist(party, [gameId])
      await host.getByTestId('begin-round').click()
      await expect(host.getByTestId('countdown')).toBeHidden({ timeout: 25000 })
      await expect.poll(async () => {
        const a = (await audits(host)).filter(x => x.quality === 'glb')
        return a.length >= ids.length && a.every(x => !!x.motion?.clip)
      }, { timeout: 30000 }).toBe(true)
      const seen = new Set<string>(), profiles = new Set<string>()
      for (let i = 0; i < 8; i++) {
        await Promise.all(party.players.map(pressAnything))
        await host.waitForTimeout(220)
        await host.getByTestId('game-layer').screenshot({ path: info.outputPath(`frame-${String(i).padStart(2, '0')}.png`) })
        for (const a of await audits(host)) if (a.motion?.clip) { seen.add(`${a.character}:${a.motion.action}→${a.motion.clip}`); if (a.motion.profile) profiles.add(a.motion.profile) }
      }
      const final = await audits(host)
      const profile = [...profiles].join('+')
      console.log(`[motion] ${gameId} profile=${profile} clips=${[...seen].join(', ')}`)
      await info.attach('motion-audit', { body: JSON.stringify({ gameId, profile, seen: [...seen], final }, null, 1), contentType: 'application/json' })
      expect(final.filter(a => a.quality === 'glb').every(a => !a.motionFallback)).toBe(true)
    } finally { await Promise.allSettled(party.contexts.map(c => c.close())) }
  })
}
