import type { Page } from '@playwright/test'
import { roundOver, sleep, tap, type Bot } from '../helpers'

async function moveStick(
  page: Page,
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  dx: number,
  dy: number,
) {
  const box = await page.getByTestId('joystick').boundingBox({ timeout: 1000 }).catch(() => null)
  if (!box) return false
  const clientX = box.x + box.width / 2 + (dx * box.width) / 2
  const clientY = box.y + box.height / 2 + (dy * box.height) / 2
  await page
    .getByTestId('joystick')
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

const bot: Bot = async (page, i) => {
  let down = false
  let angle = i * 1.4
  let step = 0

  while (!(await roundOver(page))) {
    angle += 0.45 + (i % 3) * 0.12
    const strength = Math.max(0.45, 0.92 - i * 0.06)

    if (!down) {
      down = await moveStick(page, 'pointerdown', 0, 0)
    }
    if (down) {
      const ok = await moveStick(page, 'pointermove', Math.cos(angle) * strength, Math.sin(angle) * strength)
      if (!ok) down = false
    }

    // 定期按「跳！」躍過橫臂（不同玩家間隔略有差異）
    if (step % (i === 0 ? 2 : 3) === 0) {
      await tap(page, 'btn-action').catch(() => {})
    }

    step++
    await sleep(320 + (i % 4) * 70)
  }

  if (down) {
    await moveStick(page, 'pointerup', 0, 0).catch(() => {})
  }
}

export default bot
