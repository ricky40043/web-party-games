import type { Page } from '@playwright/test'
import { roundOver, sleep, type Bot } from '../helpers'

async function moveStick(
  page: Page,
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  dx: number,
  dy: number,
) {
  const stick = page.getByTestId('joystick')
  const box = await stick.boundingBox({ timeout: 1000 }).catch(() => null)
  if (!box) return false
  const clientX = box.x + box.width / 2 + (dx * box.width) / 2
  const clientY = box.y + box.height / 2 + (dy * box.height) / 2
  await stick
    .dispatchEvent(
      type,
      {
        clientX,
        clientY,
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

// 機器人不斷變換方向在峽谷中走位閃避落石；不同 index 移動積極度略有差異
const bot: Bot = async (page, i) => {
  let down = false
  let angle = (i * Math.PI) / 4
  const strength = Math.max(0.45, 1 - i * 0.06)

  while (!(await roundOver(page))) {
    if ((await page.getByTestId('joystick').count().catch(() => 0)) === 0) {
      down = false
      await sleep(200)
      continue
    }
    angle += (Math.random() - 0.5) * 1.8 + 0.45
    const dx = Math.cos(angle) * strength
    const dy = Math.sin(angle) * strength
    if (!down) {
      down = await moveStick(page, 'pointerdown', 0, 0)
    }
    if (down) {
      await moveStick(page, 'pointermove', dx, dy)
    }
    await sleep(260 + Math.random() * 260)
  }

  if (down) {
    await moveStick(page, 'pointerup', 0, 0)
  }
}

export default bot
