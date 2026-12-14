import { expect, test } from '@playwright/test'
import { createParty, startWithPlaylist } from './helpers'
import bot from './bots/298-stage-star'

/**
 * 298 舞台搶鏡王（測試版）隔離驗收：主畫面＋N 支手機實際玩完三幕、出現結算。
 *   BASE=http://localhost:8095 PLAYERS=4 npx playwright test e2e/stage-star.spec.ts
 */
const N = Number(process.env.PLAYERS ?? 4)

test(`298 舞台搶鏡王 ${N} 人實玩到結算`, async ({ browser }, info) => {
  test.setTimeout(300_000)
  const party = await createParty(browser, N)
  const { host, players } = party
  try {
    await startWithPlaylist(party, ['298-stage-star'])
    await host.getByTestId('begin-round').click()
    const canvas = host.getByTestId('stage-star-3d')
    await expect(canvas).toHaveAttribute('data-render-engine', 'webgl', { timeout: 45_000 })
    const shots: Promise<unknown>[] = []
    const snap = (name: string, at: number) =>
      shots.push(
        new Promise((r) => setTimeout(r, at)).then(() =>
          host.screenshot({ path: info.outputPath(`298-${N}p-${name}.png`) }).catch(() => {}),
        ),
      )
    snap('act1', 14_000)
    snap('break', 36_500)
    snap('act3-boss', 75_000)
    snap('podium', 104_000)
    await Promise.all([...players.map((p, i) => bot(p, i, host)), ...shots])
    await expect(host.getByTestId('round-results')).toBeVisible({ timeout: 60_000 })
    expect(await host.getByTestId('round-results').locator('li').count()).toBe(N)
    const raw = await canvas.getAttribute('data-stage-star').catch(() => null)
    console.log('[298 最終狀態]', raw)
    await players[0].screenshot({ path: info.outputPath(`298-${N}p-phone.png`) })
  } finally {
    for (const c of party.contexts) await c.close()
  }
})
