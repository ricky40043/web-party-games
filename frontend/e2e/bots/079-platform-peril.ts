import type { Page } from '@playwright/test'
import { roundOver, sleep, tap, type Bot } from '../helpers'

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

// 操作搖桿與跳躍鍵 btn-action；不同玩家採用不同移動與跳躍節奏，自然在浮空平台間拉開勝負
const bot: Bot = async (page, i) => {
  let down = false
  let angle = i * 1.15
  let stepCount = 0
  const dir = i % 2 === 0 ? 1 : -1
  const strength = Math.max(0.45, 0.85 - i * 0.05)
  const jumpEvery = 3 + (i % 3)

  while (!(await roundOver(page))) {
    stepCount++
    angle += dir * (0.45 + Math.random() * 0.45)
    const dx = Math.cos(angle) * strength
    const dy = Math.sin(angle) * strength

    if (!down) {
      down = await moveStick(page, 'pointerdown', 0, 0)
    }
    if (down) {
      const ok = await moveStick(page, 'pointermove', dx, dy)
      if (!ok) down = false
    }

    if (stepCount % jumpEvery === 0) {
      await tap(page, 'btn-action').catch(() => {})
    }

    await sleep(240 + i * 25 + Math.random() * 140)
  }

  if (down) {
    await moveStick(page, 'pointerup', 0, 0)
  }
}

export default bot
