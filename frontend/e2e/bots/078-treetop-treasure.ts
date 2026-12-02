import type { Page } from '@playwright/test'
import { roundOver, sleep, tap, type Bot } from '../helpers'

async function moveStick(
  page: Page,
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  dx: number,
  dy: number,
): Promise<boolean> {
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

// 在巨樹樹冠間左右奔跑並定期按「跳！」（含二段跳節奏）攀爬搶寶箱
const bot: Bot = async (page, i) => {
  const speedScale = Math.max(0.55, 1 - (i % 8) * 0.05)
  let dir = i % 2 === 0 ? 1 : -1
  let down = false
  let step = 0

  while (!(await roundOver(page))) {
    // 偶爾換方向穿梭不同層樹枝
    if (step % (3 + (i % 3)) === 0) {
      dir = Math.random() < 0.55 ? -dir : dir
    }
    const dx = dir * speedScale * (0.75 + Math.random() * 0.25)

    if (!down) {
      down = await moveStick(page, 'pointerdown', dx, 0)
    } else {
      const ok = await moveStick(page, 'pointermove', dx, 0)
      if (!ok) down = false
    }

    // 定期跳躍；隔幾步補一次短間隔二段跳爬上更高層
    await tap(page, 'btn-action').catch(() => {})
    if (step % 2 === 0) {
      await sleep(180 + (i % 3) * 40)
      if (!(await roundOver(page))) {
        await tap(page, 'btn-action').catch(() => {})
      }
    }

    step++
    await sleep(260 + Math.random() * 240)
  }

  if (down) {
    await moveStick(page, 'pointerup', 0, 0)
  }
}

export default bot
