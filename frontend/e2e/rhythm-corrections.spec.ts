import { expect, test } from '@playwright/test'

async function practice(page: import('@playwright/test').Page, id: string) {
  await page.goto('/practice')
  await page.getByTestId('practice-search').fill(id.slice(0, 3))
  await page.getByTestId('practice-pick-' + id).click()
  await page.getByTestId('practice-start').click()
  const unlock = page.getByTestId('rhythm-unlock')
  const rail = page.getByTestId('phone-rhythm-canvas')
  await expect.poll(async () => await unlock.isVisible() || await rail.isVisible(), { timeout: 30000 }).toBe(true)
  if (await unlock.isVisible()) await unlock.click()
  await expect(rail).toBeVisible()
  return rail
}

test('fruit skewer accepts a forward phone thrust on the beat and rejects sideways and backwards motion', async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('wpg.phonePreferences', JSON.stringify({ motion: true, vibration: false, confirmed: true }))
    sessionStorage.setItem('wpg.sensorGranted.motion', '1')
    Object.defineProperty(DeviceMotionEvent, 'requestPermission', { configurable: true, value: async () => 'granted' })
  })
  const rail = await practice(page, '265-fruit-skewer-beat')
  const retry = page.getByRole('button', { name: '改用體感' })
  if (await retry.isVisible()) await retry.click()
  await page.evaluate(() => {
    let busy = false
    const sent = new Set<number>()
    function sample(x: number, z: number) {
      window.dispatchEvent(new DeviceMotionEvent('devicemotion', { acceleration: { x, y: 0, z } }))
    }
    function update() {
      const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="phone-rhythm-canvas"]')
      if (!canvas) return
      const now = Number(canvas.dataset.songMs)
      const beat = Number(canvas.dataset.beatAt)
      if (!busy) sample(0, 0)
      if (!busy && beat > 0 && now >= beat - 22 && now <= beat + 85 && !sent.has(beat) && sent.size < 3) {
        sent.add(beat)
        const x = sent.size === 1 ? 14 : 0
        const z = sent.size === 1 ? 0 : sent.size === 2 ? 12 : -12
        busy = true
        sample(x, z)
        setTimeout(() => sample(x, z), 20)
        setTimeout(() => { busy = false }, 53)
      }
      requestAnimationFrame(update)
    }
    update()
  })
  await expect(page.getByTestId('swing-feedback')).toHaveText('已偵測 1 次穿刺', { timeout: 15000 })
  await expect(page.getByTestId('rhythm-feedback')).toHaveAttribute('data-grade', 'perfect')
  await expect(rail).toBeVisible()
  await expect(page.getByTestId('btn-swing')).toHaveCount(0)
})

test('conductor shows the one Beethoven theme and playable quarter notes', async ({ page }) => {
  const rail = await practice(page, '034-conductor')
  await expect(page.getByTestId('controller-prompt')).toHaveText('貝多芬《歡樂頌》・跟著四拍揮動')
  await expect(rail).toHaveAttribute('data-beat-at', /\d+/)
  await expect(page.getByTestId('controller-prompt')).toHaveText(/歡樂頌/)
})
