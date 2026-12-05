import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'

// Real-flow acceptance for reviewed GLB characters (emulated phones only; not a real device).
// CHARACTERS=luffy,goku npx playwright test e2e/anime-series-models.spec.ts
const ids = (process.env.CHARACTERS ?? 'luffy').split(',').filter(Boolean)
const out = 'test-results/anime-series-models'

test('phone pick → preview GLB → tap wave → confirm → host vortex arrival', async ({ browser }) => {
  test.setTimeout(60_000 + ids.length * 45_000)
  fs.mkdirSync(out, { recursive: true })
  const hostContext = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const contexts = [hostContext]
  const errors: string[] = []
  try {
    const host = await hostContext.newPage()
    host.on('pageerror', e => errors.push('host: ' + e.message))
    await host.goto('/')
    await host.getByTestId('create-room').click()
    const roomId = (await host.getByTestId('room-id').textContent())!.trim()
    await expect(host.getByTestId('lobby-scene').locator('canvas')).toBeVisible()
    for (const [i, id] of ids.entries()) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
      contexts.push(ctx)
      const page: Page = await ctx.newPage()
      page.on('pageerror', e => errors.push(id + ': ' + e.message))
      await page.goto('/join/' + roomId)
      await page.getByTestId('join-character-search').fill(id)
      const card = page.getByTestId('join-character-' + id)
      await expect(card.locator('[data-source="model"]')).toBeVisible()
      await card.click()
      await expect(page.getByTestId('character-preview')).toBeVisible()
      await expect(page.getByTestId('character-model-quality')).toHaveText('高品質模型', { timeout: 20_000 })
      const canvas = page.getByTestId('preview-scene').locator('canvas')
      await page.waitForTimeout(500)
      await page.screenshot({ path: `${out}/${id}-1-preview.png` })
      await canvas.tap()
      await page.waitForTimeout(450)
      await page.screenshot({ path: `${out}/${id}-2-wave.png` })
      await page.getByTestId('confirm-character').click()
      await expect(card).toHaveAttribute('aria-pressed', 'true')
      await page.getByTestId('join-name')?.fill?.('P' + (i + 1)).catch(() => {})
      await page.getByTestId('join-btn').click()
      await expect(host.getByTestId(/^lobby-pose-/)).toHaveCount(i + 1)
      for (const [k, ms] of [[0, 350], [1, 700], [2, 1800]] as const) {
        await host.waitForTimeout(k === 0 ? ms : ms - [350, 700, 1800][k - 1])
        await host.screenshot({ path: `${out}/${id}-3-host-${k}.png` })
      }
      await host.waitForTimeout(1500)
      await host.screenshot({ path: `${out}/${id}-4-host-landed.png` })
      await expect(host.locator(`[data-character="${id}"]`).first()).toBeAttached()
    }
  } finally {
    fs.writeFileSync(`${out}/errors.txt`, errors.join('\n'))
    await Promise.all(contexts.map(c => c.close()))
  }
  expect(errors).toEqual([])
})
