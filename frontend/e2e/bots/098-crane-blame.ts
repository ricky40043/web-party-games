import type { Page } from '@playwright/test'
import { roundOver, sleep, tap, type Bot } from '../helpers'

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

// 隨機方向亂跑；偶爾按「放箱」（輪到操作起重機時才有作用）。index 不同，推桿力道與按鍵頻率不同
const bot: Bot = async (page, i) => {
  const strength = Math.max(0.45, 1 - i * 0.07)
  let down = false
  let step = 0
  while (!(await roundOver(page))) {
    const a = Math.random() * Math.PI * 2
    down = await stick(page, down ? 'pointermove' : 'pointerdown', Math.cos(a) * strength, Math.sin(a) * strength)
    step++
    if (step % (3 + (i % 4)) === 0 && (await page.getByTestId('btn-action').count().catch(() => 0)) > 0) {
      await tap(page, 'btn-action').catch(() => {})
    }
    await sleep(300 + Math.random() * 300)
  }
  if (down) await stick(page, 'pointerup', 0, 0)
}

export default bot
