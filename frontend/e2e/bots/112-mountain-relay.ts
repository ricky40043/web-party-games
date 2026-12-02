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

// 隨機方向推搖桿（偏向往上，才看得到接力）；不是當棒時手機被鎖住，pointerdown 不會有作用，
// 所以每輪都重新按下。不同 index 往上推的比例不同，個人貢獻才會有差。
const bot: Bot = async (page, i) => {
  const upBias = 0.3 + (i % 4) * 0.15
  while (!(await roundOver(page))) {
    await stick(page, 'pointerdown', 0, 0)
    const a = Math.random() < upBias ? -Math.PI / 2 + (Math.random() - 0.5) * 1.2 : Math.random() * Math.PI * 2
    await stick(page, 'pointermove', Math.cos(a), Math.sin(a))
    if ((await page.getByTestId('btn-action').count().catch(() => 0)) > 0) await tap(page, 'btn-action').catch(() => {})
    await sleep(300 + Math.random() * 300)
  }
  await stick(page, 'pointerup', 0, 0)
}

export default bot
