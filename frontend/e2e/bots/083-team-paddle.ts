import type { Page } from '@playwright/test'
import { roundOver, sleep, type Bot } from '../helpers'

async function useFallback(page: Page) {
  const t = page.getByTestId('toggle-fallback')
  if ((await t.count()) > 0 && (await t.textContent())?.includes('改用按鍵操作')) await t.click().catch(() => {})
}

// 每 0.6～1.2 秒揮一次（按住一下再放開），不同 index 的間隔不同，隊內偶爾會剛好齊划
const bot: Bot = async (page, i) => {
  const gap = 600 + ((i * 97) % 600)
  while (!(await roundOver(page))) {
    await useFallback(page)
    const btn = page.getByTestId('btn-swing')
    await btn.dispatchEvent('pointerdown', { pointerId: 1, isPrimary: true, button: 0 }, { timeout: 1000 }).catch(() => {})
    await sleep(120)
    await btn.dispatchEvent('pointerup', { pointerId: 1, isPrimary: true, button: 0 }, { timeout: 1000 }).catch(() => {})
    await sleep(Math.min(1200, Math.max(600, gap + Math.round((Math.random() - 0.5) * 150))) - 120)
  }
}
export default bot
