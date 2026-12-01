import { roundOver, sleep, type Bot } from '../helpers'

/** 無頭瀏覽器沒有感測器：控制器應已是替代模式，若還顯示「改用按鍵操作」才點 */
async function ensureFallback(page: Parameters<Bot>[0]) {
  const t = page.getByTestId('toggle-fallback')
  if ((await t.count()) && ((await t.textContent()) ?? '').includes('改用按鍵操作')) await t.click().catch(() => {})
}

// 每 0.5～0.7 秒揮一下（按下立刻放開）；每人的節奏不同，對到拍子的次數就不同
const bot: Bot = async (page, i) => {
  const gap = 500 + ((i * 29) % 200)
  while (!(await roundOver(page))) {
    await ensureFallback(page)
    const btn = page.getByTestId('btn-swing')
    await btn.dispatchEvent('pointerdown', { pointerId: 1, isPrimary: true, button: 0 }).catch(() => {})
    await btn.dispatchEvent('pointerup', { pointerId: 1, isPrimary: true, button: 0 }).catch(() => {})
    await sleep(gap)
  }
}
export default bot
