import { roundOver, sleep, type Bot } from '../helpers'

/** 無頭瀏覽器沒有感測器：控制器應已是替代模式，若還顯示「改用按鍵操作」才點 */
async function ensureFallback(page: Parameters<Bot>[0]) {
  const t = page.getByTestId('toggle-fallback')
  if ((await t.count()) && ((await t.textContent()) ?? '').includes('改用按鍵操作')) await t.click().catch(() => {})
}

// 替代操作是按住蓄力（0.9 秒充滿）：每人按住的時間不同（400～800ms），命中率因此有差異
const HOLD = [560, 600, 520, 650, 480, 700, 440, 780]

const bot: Bot = async (page, i) => {
  const hold = HOLD[i % HOLD.length]
  while (!(await roundOver(page))) {
    await ensureFallback(page)
    const btn = page.getByTestId('btn-swing')
    await btn.dispatchEvent('pointerdown', { pointerId: 1, isPrimary: true, button: 0 }).catch(() => {})
    await sleep(hold)
    await btn.dispatchEvent('pointerup', { pointerId: 1, isPrimary: true, button: 0 }).catch(() => {})
    await sleep(1100) // 出手後冷卻 1 秒
  }
}
export default bot
