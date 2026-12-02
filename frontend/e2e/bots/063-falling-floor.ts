import type { Page } from '@playwright/test'
import { roundOver, sleep, type Bot } from '../helpers'

async function moveStick(
  page: Page,
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  dx: number,
  dy: number,
): Promise<boolean> {
  const joy = page.getByTestId('joystick')
  const box = await joy.boundingBox({ timeout: 1000 }).catch(() => null)
  if (!box) return false
  const clientX = box.x + box.width / 2 + (dx * box.width) / 2
  const clientY = box.y + box.height / 2 + (dy * box.height) / 2
  await joy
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

// 不同 index 的機器人以不同轉速與偏移繞行，避免原地站到掉下去，同時自然分出勝負
const bot: Bot = async (page, i) => {
  let down = false
  let angle = i * 1.1
  const dir = i % 2 === 0 ? 1 : -1
  const strength = Math.max(0.45, 0.85 - i * 0.05)

  while (!(await roundOver(page))) {
    angle += dir * (0.55 + Math.random() * 0.45)
    const dx = Math.cos(angle) * strength
    const dy = Math.sin(angle) * strength
    if (!down) {
      down = await moveStick(page, 'pointerdown', 0, 0)
    }
    if (down) {
      const ok = await moveStick(page, 'pointermove', dx, dy)
      if (!ok) down = false
    }
    await sleep(220 + i * 25 + Math.random() * 140)
  }

  if (down) {
    await moveStick(page, 'pointerup', 0, 0)
  }
}

export default bot
