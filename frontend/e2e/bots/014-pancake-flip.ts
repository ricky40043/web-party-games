import type { Page } from '@playwright/test'
import { roundOver, sleep, type Bot } from '../helpers'

async function useFallback(page: Page) {
  const t = page.getByTestId('toggle-fallback')
  if ((await t.count()) > 0 && (await t.textContent())?.includes('改用按鍵操作')) await t.click().catch(() => {})
}

// 替代操作 0.9 秒蓄滿：按住 200～700ms ≈ 力道 0.22～0.78。
// 依 index 選不同的目標按住時間，有人常翻得剛好、有人常太小或飛出去，名次才有差異
const bot: Bot = async (page, i) => {
  const target = 200 + ((i * 3) % 8) * 70
  let n = 0
  while (!(await roundOver(page))) {
    await useFallback(page)
    const hold = Math.max(200, Math.min(700, target + ((n++ % 3) - 1) * 40))
    const btn = page.getByTestId('btn-swing')
    await btn.dispatchEvent('pointerdown', { pointerId: 1, isPrimary: true, button: 0 }).catch(() => {})
    await sleep(hold)
    await btn.dispatchEvent('pointerup', { pointerId: 1, isPrimary: true, button: 0 }).catch(() => {})
    await sleep(850) // 等落下動畫
  }
}
export default bot
