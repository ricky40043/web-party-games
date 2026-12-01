import type { Page } from '@playwright/test'
import { roundOver, sleep, type Bot } from '../helpers'

async function useFallback(page: Page) {
  const t = page.getByTestId('toggle-fallback')
  if ((await t.count()) > 0 && (await t.textContent())?.includes('改用按鍵操作')) await t.click().catch(() => {})
}

// 按住 700→280ms（index 越小力道越大），放開後再等一下，整體節奏約 0.8～1.0 秒一槳
const bot: Bot = async (page, i) => {
  const hold = 700 - i * 60
  const gap = 300 + i * 30
  while (!(await roundOver(page))) {
    await useFallback(page)
    const btn = page.getByTestId('btn-swing')
    await btn.dispatchEvent('pointerdown', { pointerId: 1, isPrimary: true, button: 0 }).catch(() => {})
    await sleep(hold)
    await btn.dispatchEvent('pointerup', { pointerId: 1, isPrimary: true, button: 0 }).catch(() => {})
    await sleep(gap)
  }
}
export default bot
