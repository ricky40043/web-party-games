import type { Page } from '@playwright/test'
import { roundOver, sleep, tap, type Bot } from '../helpers'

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

// 定期切換方向在草地上奔跑搶旗，並定時按「衝刺」；index 越小推得越積極
const bot: Bot = async (page, i) => {
  const strength = Math.max(0.45, 1 - i * 0.06)
  let down = false
  let step = 0

  while (!(await roundOver(page))) {
    const angle = Math.random() * Math.PI * 2
    const dx = Math.cos(angle) * strength
    const dy = Math.sin(angle) * strength
    if (!down) {
      down = await moveStick(page, 'pointerdown', dx, dy)
    } else {
      down = await moveStick(page, 'pointermove', dx, dy)
    }

    step++
    if (step % (5 + (i % 3)) === 0) {
      await tap(page, 'btn-action').catch(() => {})
    }

    await sleep(320 + Math.random() * 280)
  }

  if (down) {
    await moveStick(page, 'pointerup', 0, 0)
  }
}

export default bot
