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

// 機器人以不同幅度和方向在橋上走位，自然產生互推、躲火與淘汰勝負
const bot: Bot = async (page, i) => {
  let down = false
  let angle = i * 1.35
  const dir = i % 2 === 0 ? 1 : -1
  // 玩家 0 偏保守留在中央附近，其餘玩家移動幅度更大，容易在互推或衝過頭時分出勝負
  const strength = i === 0 ? 0.35 : Math.min(0.85, 0.5 + i * 0.08)

  while (!(await roundOver(page))) {
    angle += dir * (0.7 + Math.random() * 0.5)
    const dx = Math.cos(angle) * strength
    const dy = Math.sin(angle) * strength * 0.65
    if (!down) {
      down = await moveStick(page, 'pointerdown', 0, 0)
    }
    if (down) {
      const ok = await moveStick(page, 'pointermove', dx, dy)
      if (!ok) down = false
    }
    await sleep(240 + i * 30 + Math.random() * 140)
  }

  if (down) {
    await moveStick(page, 'pointerup', 0, 0)
  }
}

export default bot
