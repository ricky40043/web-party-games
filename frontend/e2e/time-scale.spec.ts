import { expect, test } from '@playwright/test'
import { createParty, startWithPlaylist } from './helpers'

test('房主賽前時間拉桿：0.5～2 倍、實際秒數、實際結算與下一款重設', async ({ browser }) => {
  const party = await createParty(browser, 2)
  const { host } = party
  try {
    await startWithPlaylist(party, ['001-mash-sprint', '047-stroop-color'])
    const slider = host.getByTestId('game-time-scale')
    await expect(slider).toHaveValue('1')
    await expect(slider).toHaveAttribute('min', '0.5')
    await expect(slider).toHaveAttribute('max', '2')
    await slider.fill('0.5')
    await expect(host.getByTestId('scaled-duration')).toHaveText('10 秒')
    await slider.fill('2')
    await expect(host.getByTestId('scaled-duration')).toHaveText('40 秒')
    await host.getByTestId('reset-time-scale').click()
    await expect(slider).toHaveValue('1')
    await slider.fill('0.5')
    await host.getByTestId('begin-round').click()
    await expect(host.getByTestId('countdown')).toBeVisible()
    await expect(host.getByTestId('instructions')).toBeHidden()
    await expect(host.getByTestId('round-time-scale')).toHaveText('時間 ×0.5')
    await expect(host.getByTestId('countdown')).toBeHidden()
    const started = Date.now()
    await expect(host.getByTestId('round-results')).toBeVisible({ timeout: 35_000 })
    expect(Date.now() - started).toBeGreaterThanOrEqual(8000)
    await host.getByTestId('next-round').click()
    await expect(slider).toHaveValue('1')
    await slider.fill('0.5')
    await expect(host.getByTestId('instructions')).toContainText('預設 5 秒 → 2.5 秒')
    await slider.fill('2')
    await expect(host.getByTestId('instructions')).toContainText('預設 5 秒 → 10 秒')
  } finally {
    await Promise.allSettled(party.contexts.map(c => c.close()))
  }
})
