import type { Page } from '@playwright/test'
import { roundOver, sleep, type Bot } from '../helpers'

async function stick(page: Page, type: 'pointerdown' | 'pointermove' | 'pointerup', dx: number, dy: number) {
  const el = page.getByTestId('joystick')
  const box = await el.boundingBox({ timeout: 1000 }).catch(() => null)
  if (!box) return false
  await el
    .dispatchEvent(
      type,
      {
        clientX: box.x + box.width / 2 + (dx * box.width) / 2,
        clientY: box.y + box.height / 2 + (dy * box.height) / 2,
        pointerId: 1,
        pointerType: 'touch',
        isPrimary: true,
        button: 0,
      },
      { timeout: 1000 },
    )
    .catch(() => {})
  return true
}

/** 無頭瀏覽器沒有感測器，控制器通常已是搖桿；若還顯示「改用按鍵操作」才點 */
async function ensureFallback(page: Page) {
  const t = page.getByTestId('toggle-fallback')
  if ((await t.count().catch(() => 0)) && ((await t.textContent().catch(() => '')) ?? '').includes('改用按鍵操作'))
    await t.click({ timeout: 1000 }).catch(() => {})
}

// 替代搖桿隨機方向推動推板；index 越小推得越用力
const bot: Bot = async (page, i) => {
  const strength = Math.max(0.5, 1 - i * 0.06)
  await ensureFallback(page)
  let down = false
  while (!(await roundOver(page))) {
    const a = Math.random() * Math.PI * 2
    down = await stick(page, down ? 'pointermove' : 'pointerdown', Math.cos(a) * strength, Math.sin(a) * strength)
    await sleep(300 + Math.random() * 300)
  }
  if (down) await stick(page, 'pointerup', 0, 0)
}

export default bot
