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

// 機器人持續往右前方奔跑並上下蛇行閃避木箱與泥潭；不同玩家推進力道略有差異，自然分出勝負
const bot: Bot = async (page, i) => {
  let down = false
  let phase = i * 1.4
  const forwardBase = i === 0 ? 0.92 : Math.max(0.45, 0.85 - i * 0.08)

  while (!(await roundOver(page))) {
    phase += 0.65 + Math.random() * 0.45
    const dx = Math.min(1, forwardBase + (Math.random() - 0.5) * 0.14)
    const dy = Math.sin(phase) * (i === 0 ? 0.48 : 0.65)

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
