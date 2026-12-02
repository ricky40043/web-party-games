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

// 隨機走位、偶爾丟雪球；不同 index 丟的頻率不同，名次才會有差
const bot: Bot = async (page, i) => {
  let down = false
  const throwRate = 0.35 + (i % 4) * 0.15
  while (!(await roundOver(page))) {
    if (!down) down = await stick(page, 'pointerdown', 0, 0)
    if (down) {
      const a = Math.random() * Math.PI * 2
      if (!(await stick(page, 'pointermove', Math.cos(a), Math.sin(a)))) down = false
    }
    if (Math.random() < throwRate && (await page.getByTestId('btn-action').count().catch(() => 0)) > 0) {
      await tap(page, 'btn-action').catch(() => {})
    }
    await sleep(300 + Math.random() * 300)
  }
  if (down) await stick(page, 'pointerup', 0, 0)
}

export default bot
