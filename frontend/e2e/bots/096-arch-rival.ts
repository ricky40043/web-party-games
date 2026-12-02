import type { Page } from '@playwright/test'
import { roundOver, sleep, tap, type Bot } from '../helpers'

async function stick(page: Page, type: 'pointerdown' | 'pointermove' | 'pointerup', dx: number, dy: number): Promise<boolean> {
  const joy = page.getByTestId('joystick')
  const box = await joy.boundingBox({ timeout: 1000 }).catch(() => null)
  if (!box) return false
  const clientX = box.x + box.width / 2 + (dx * box.width) / 2
  const clientY = box.y + box.height / 2 + (dy * box.height) / 2
  return joy
    .dispatchEvent(type, { clientX, clientY, pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 }, { timeout: 1000 })
    .then(() => true)
    .catch(() => false)
}

// 傾斜遊戲：無頭瀏覽器沒有感測器，沒有虛擬搖桿時先切到按鍵操作，再隨機左右推搖桿
const bot: Bot = async (page, i) => {
  let down = false
  while (!(await roundOver(page))) {
    if ((await page.getByTestId('joystick').count().catch(() => 0)) === 0) {
      down = false
      const toggle = page.getByTestId('toggle-fallback')
      if ((await toggle.count().catch(() => 0)) > 0) await toggle.click({ timeout: 1000 }).catch(() => {})
      await sleep(300)
      continue
    }
    if (!down) down = await stick(page, 'pointerdown', 0, 0)
    if (down) {
      const a = Math.random() * Math.PI * 2
      // 不同 index 推的力道不同，名次才會有差
      const mag = 0.4 + ((i * 0.13) % 0.6)
      if (!(await stick(page, 'pointermove', Math.cos(a) * mag, Math.sin(a) * mag))) down = false
    }
    if ((await page.getByTestId('btn-action').count().catch(() => 0)) > 0) await tap(page, 'btn-action').catch(() => {})
    await sleep(300 + Math.random() * 300)
  }
  if (down) await stick(page, 'pointerup', 0, 0)
}

export default bot
