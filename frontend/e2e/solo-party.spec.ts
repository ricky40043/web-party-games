import { expect, test } from '@playwright/test'

test('首頁有獨立單機／聚會直玩入口，直開 /solo 完全不建 WebSocket', async ({ page }) => {
  const sockets: string[] = []
  const errors: string[] = []
  page.on('websocket', (ws) => {
    if (new URL(ws.url()).pathname === '/ws') sockets.push(ws.url())
  })
  page.on('pageerror', (err) => errors.push(err.message))

  await page.goto('/solo')
  await expect(page.getByTestId('solo-party-view')).toBeVisible()
  expect(sockets).toHaveLength(0)

  await page.getByTestId('solo-exit').click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByTestId('open-solo-party')).toBeVisible()
  await page.getByTestId('open-solo-party').click()
  await expect(page).toHaveURL(/\/solo$/)
  await expect(page.getByTestId('solo-party-view')).toBeVisible()
  expect(errors).toHaveLength(0)
})

test('單人直開 #312 2048 可直接按方向鍵得分且零錯誤', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))

  await page.goto('/solo?game=312-battle-2048')
  await page.getByTestId('solo-tab-solo').click()
  await page.getByTestId('solo-pick-312-battle-2048').click()
  await expect(page.getByTestId('solo-count-1')).toBeVisible()
  await page.getByTestId('solo-start').click()
  await expect(page.getByTestId('b2048-up')).toBeVisible()
  await page.getByTestId('b2048-left').click()
  await page.getByTestId('b2048-up').click()
  await page.getByTestId('b2048-right').click()
  await page.getByTestId('b2048-down').click()
  expect(errors).toHaveLength(0)
})

test('單機大螢幕主持直開 #314 定時炸彈與 #316 注音挑戰可操作', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))

  await page.goto('/solo')
  await page.getByTestId('solo-tab-host').click()
  await page.getByTestId('solo-pick-316-bopomofo-blitz').click()
  await page.getByTestId('solo-start').click()
  await expect(page.getByTestId('bp-host-correct')).toBeVisible()
  await page.getByTestId('bp-host-correct').click()
  await page.getByTestId('bp-host-next').click()
  await page.getByTestId('solo-back').click()

  await page.getByTestId('solo-pick-314-time-bomb-topic').click()
  await page.getByTestId('solo-start').click()
  await expect(page.getByTestId('solo-stage')).toBeVisible()
  await page.waitForTimeout(600)
  expect(errors).toHaveLength(0)
})
