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

// 模擬潛水尋寶節奏：往下潛水左右搜尋寶藏，數秒後往上游回水面換氣
const bot: Bot = async (page, i) => {
  let down = false
  let cycle = 0
  const strength = Math.max(0.6, 0.95 - i * 0.05)

  while (!(await roundOver(page))) {
    cycle += 1
    const phase = cycle % 6
    let dx = 0
    let dy = 0

    if (phase === 0 || phase === 1) {
      // 下潛尋寶（螢幕座標 dy > 0 往下）
      dx = (Math.random() - 0.5) * 1.1
      dy = 0.85 * strength
    } else if (phase === 2 || phase === 3) {
      // 在海底左右巡航撿寶
      dx = (cycle % 2 === 0 ? 1 : -1) * strength
      dy = (Math.random() - 0.35) * 0.45
    } else {
      // 往上游回水面換氣（螢幕座標 dy < 0 往上）
      dx = (Math.random() - 0.5) * 0.6
      dy = -0.95 * strength
    }

    if (!down) {
      down = await moveStick(page, 'pointerdown', dx, dy)
    } else {
      down = await moveStick(page, 'pointermove', dx, dy)
    }
    await sleep(650 + Math.random() * 400)
  }

  if (down) {
    await moveStick(page, 'pointerup', 0, 0)
  }
}

export default bot
