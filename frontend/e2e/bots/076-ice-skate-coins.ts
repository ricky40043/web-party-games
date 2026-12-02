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

// 在溜冰場上定時變換方向滑行撿幣，index 越小推得越積極
const bot: Bot = async (page, i) => {
  const strength = Math.max(0.5, 1 - i * 0.06)
  let down = false
  let angle = (i * 1.1) % (Math.PI * 2)

  while (!(await roundOver(page))) {
    // 模擬溜冰轉彎弧線，偶爾大幅轉向
    angle += (Math.random() - 0.5) * 2.1
    const dx = Math.cos(angle) * strength
    const dy = Math.sin(angle) * strength
    if (!down) {
      down = await moveStick(page, 'pointerdown', dx, dy)
    } else {
      down = await moveStick(page, 'pointermove', dx, dy)
    }
    await sleep(360 + Math.random() * 320)
  }

  if (down) {
    await moveStick(page, 'pointerup', 0, 0)
  }
}

export default bot
