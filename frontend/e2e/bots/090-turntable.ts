import type { Page } from '@playwright/test'
import { roundOver, sleep, type Bot } from '../helpers'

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

// 在旋轉盤上隨機方向奔跑撿寶物
const bot: Bot = async (page, i) => {
  const strength = Math.max(0.5, 1 - i * 0.06)
  let down = false
  while (!(await roundOver(page))) {
    const a = Math.random() * Math.PI * 2
    down = await stick(page, down ? 'pointermove' : 'pointerdown', Math.cos(a) * strength, Math.sin(a) * strength)
    await sleep(300 + Math.random() * 300)
  }
  if (down) await stick(page, 'pointerup', 0, 0)
}

export default bot
