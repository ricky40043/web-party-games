import type { Page } from '@playwright/test'
import { roundOver, sleep, type Bot } from '../helpers'

/** 對搖桿派發 touch 的 pointer 事件；(dx, dy) 是相對中心的 -1..1 方向 */
async function fire(page: Page, type: 'pointerdown' | 'pointermove' | 'pointerup', dx: number, dy: number) {
  await page.getByTestId('joystick').evaluate(
    (el, { type, dx, dy }) => {
      const r = el.getBoundingClientRect()
      el.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          pointerType: 'touch',
          buttons: type === 'pointerup' ? 0 : 1,
          clientX: r.left + r.width / 2 + (dx * r.width) / 2,
          clientY: r.top + r.height / 2 + (dy * r.height) / 2,
        }),
      )
    },
    { type, dx, dy },
    { timeout: 1000 },
  )
}

/** 無頭瀏覽器沒有感測器，控制器通常已是搖桿；若還顯示「改用按鍵操作」才點 */
async function ensureFallback(page: Page) {
  const t = page.getByTestId('toggle-fallback')
  if ((await t.count().catch(() => 0)) && ((await t.textContent().catch(() => '')) ?? '').includes('改用按鍵操作')) await t.click({ timeout: 1000 }).catch(() => {})
}

// 每 300～600ms 換一個隨機方向；index 越小推得越輕（越穩），撐得越久
const bot: Bot = async (page, i) => {
  const strength = 0.15 + i * 0.1
  let down = false
  while (!(await roundOver(page))) {
    if ((await page.getByTestId('joystick').count().catch(() => 0)) === 0) {
      await ensureFallback(page)
      await sleep(200)
      continue
    }
    const a = Math.random() * Math.PI * 2
    try {
      if (!down) {
        await fire(page, 'pointerdown', 0, 0)
        down = true
      }
      await fire(page, 'pointermove', Math.cos(a) * strength, Math.sin(a) * strength)
    } catch {
      down = false
    }
    await sleep(300 + Math.random() * 300)
  }
  if (down) await fire(page, 'pointerup', 0, 0).catch(() => {})
}
export default bot
