import { writeFileSync } from 'node:fs'
import { test } from '@playwright/test'

/**
 * 視覺品質量測：每款 8 人（受該款人數上限限制）跑 3 秒，量角色大小與背景單調程度，輸出 JSON 與總覽圖。
 *   npx playwright test -c playwright.visual-audit.config.ts
 *   AUDIT_GAMES=001-mash-sprint,150-rocking-race AUDIT_PLAYERS=4 npx playwright test -c playwright.visual-audit.config.ts
 */
test('視覺品質量測', async ({ page }, info) => {
  test.setTimeout(0)
  await page.goto('/e2e/visual-audit-harness.html')
  await page.waitForFunction(() => Array.isArray((window as any).auditGames))
  const all: string[] = await page.evaluate(() => (window as any).auditGames)
  const ids = process.env.AUDIT_GAMES ? process.env.AUDIT_GAMES.split(',') : all
  const n = Number(process.env.AUDIT_PLAYERS ?? 8)
  const out = process.env.AUDIT_OUT ?? info.outputPath('')
  const results: unknown[] = []
  for (const id of ids) {
    const r = await page.evaluate(({ id, n }) => (window as any).auditGame(id, n), { id, n }).catch((e) => ({ id, error: String(e) }))
    results.push(r)
    console.log(JSON.stringify(r))
  }
  writeFileSync(`${out}/visual-audit-${n}p.json`, JSON.stringify(results, null, 1))
  await page.setViewportSize({ width: 1920, height: 1200 })
  const pages = await page.evaluate(() => (window as any).buildSheet(0))
  for (let i = 0; i < pages; i++) {
    await page.evaluate((i) => (window as any).buildSheet(i), i)
    await page.waitForTimeout(150)
    await page.locator('#sheet').screenshot({ path: `${out}/sheet-${n}p-${String(i + 1).padStart(2, '0')}.png` })
  }
})
