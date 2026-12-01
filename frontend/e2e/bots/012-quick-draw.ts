import type { Page } from '@playwright/test'
import { roundOver, sleep, type Bot } from '../helpers'

/** 無頭瀏覽器沒有感測器：確保是按鍵替代模式 */
export async function useFallback(page: Page) {
  const t = page.getByTestId('toggle-fallback')
  if ((await t.count()) > 0 && (await t.textContent())?.includes('改用按鍵操作')) await t.click().catch(() => {})
}

async function prompt(page: Page) {
  try {
    return (await page.getByTestId('controller-prompt').textContent({ timeout: 300 })) ?? ''
  } catch {
    return ''
  }
}

// 看到「拔槍！」才出手；index 越小反應越快（按住時間 200～700ms）。index 7 偶爾偷跑
const bot: Bot = async (page, i) => {
  const reaction = 50 + i * 40
  const hold = 200 + Math.round((i / 7) * 500)
  let swings = 0
  while (!(await roundOver(page))) {
    await useFallback(page)
    const p = await prompt(page)
    const cheat = i === 7 && swings % 3 === 0 && p.includes('預備')
    if (!p.includes('拔槍') && !cheat) {
      await sleep(60)
      continue
    }
    await sleep(reaction)
    const btn = page.getByTestId('btn-swing')
    await btn.dispatchEvent('pointerdown', { pointerId: 1, isPrimary: true, button: 0 }).catch(() => {})
    await sleep(hold)
    await btn.dispatchEvent('pointerup', { pointerId: 1, isPrimary: true, button: 0 }).catch(() => {})
    swings++
    // 等這一輪結束（提示文字改變）再看下一輪
    for (let k = 0; k < 40 && !(await roundOver(page)); k++) {
      if (!(await prompt(page)).includes('拔槍')) break
      await sleep(100)
    }
  }
}
export default bot
