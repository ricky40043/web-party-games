import type { Page } from '@playwright/test'
import { roundOver, sleep, type Bot } from '../helpers'

async function useFallback(page: Page) {
  const t = page.getByTestId('toggle-fallback')
  if ((await t.count()) > 0 && (await t.textContent())?.includes('改用按鍵操作')) {
    await t.click({ timeout: 1000 }).catch(() => {})
  }
}

/**
 * 069 迷你三項 Bot：
 * 透過手機 prompt 偵測目前項目，依序採用對應技巧操作 btn-swing：
 * - 🏊 游泳：穩定節奏（總週期 ~520~660ms）
 * - 🚴 騎車：快速連揮（短按快放）
 * - 🏃 跑步：長按蓄力（高 power 大步幅）
 */
const bot: Bot = async (page, i) => {
  while (!(await roundOver(page))) {
    await useFallback(page)
    const bodyText = (await page.locator('body').textContent({ timeout: 1000 }).catch(() => '')) ?? ''

    let hold: number
    let gap: number
    if (bodyText.includes('🚴')) {
      // 騎車：快速連揮
      hold = 80 + i * 15
      gap = 110 + i * 20
    } else if (bodyText.includes('🏃')) {
      // 跑步：按久蓄力大力揮動
      hold = Math.max(450, 740 - i * 45)
      gap = 120 + i * 20
    } else {
      // 游泳：穩定節奏（0.35～0.75s）
      hold = 220
      gap = 300 + i * 35
    }

    const btn = page.getByTestId('btn-swing')
    await btn
      .dispatchEvent('pointerdown', { pointerId: 1, isPrimary: true, button: 0 }, { timeout: 1000 })
      .catch(() => {})
    await sleep(hold)
    await btn
      .dispatchEvent('pointerup', { pointerId: 1, isPrimary: true, button: 0 }, { timeout: 1000 })
      .catch(() => {})
    await sleep(gap)
  }
}

export default bot
