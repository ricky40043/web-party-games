import { roundOver, sleep, type Bot } from '../helpers'

/** 無頭瀏覽器沒有感測器：控制器應已是替代模式，若還顯示「改用按鍵操作」才點 */
async function ensureFallback(page: Parameters<Bot>[0]) {
  const t = page.getByTestId('toggle-fallback')
  if ((await t.count()) && ((await t.textContent()) ?? '').includes('改用按鍵操作')) await t.click().catch(() => {})
}

// 替代操作是按住蓄力、放開出手：每 0.5～1.2 秒揮一次，每人按住時間不同（力道不同）
const bot: Bot = async (page, i) => {
  const hold = 150 + (i % 4) * 80
  while (!(await roundOver(page))) {
    await ensureFallback(page)
    const btn = page.getByTestId('btn-swing')
    await btn.dispatchEvent('pointerdown', { pointerId: 1, isPrimary: true, button: 0 }, { timeout: 1000 }).catch(() => {})
    await sleep(hold)
    await btn.dispatchEvent('pointerup', { pointerId: 1, isPrimary: true, button: 0 }, { timeout: 1000 }).catch(() => {})
    await sleep(Math.max(100, 500 + Math.random() * 700 - hold))
  }
}
export default bot
