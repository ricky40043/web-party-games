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

// 踩踩大戰：用搖桿左右在多層跳台間來回移動，並定時按「跳！」躍起踩對手頭頂
const bot: Bot = async (page, i) => {
  let down = false
  let step = 0
  // 偶數與奇數玩家初始方向相反，快速往中央交會
  let dir = i % 2 === 0 ? 1 : -1

  while (!(await roundOver(page))) {
    // 定期切換左右方向，避免卡在牆角
    if (step > 0 && step % (3 + (i % 3)) === 0) {
      dir = -dir
    }
    const dx = dir * (0.65 + (i % 3) * 0.12)
    // 偶爾微幅上下推搖桿（包含輔助跳躍或下穿跳台）
    const dy = step % 7 === 0 ? -0.35 : 0

    if (!down) {
      down = await moveStick(page, 'pointerdown', dx, dy)
    } else {
      down = await moveStick(page, 'pointermove', dx, dy)
    }

    // 頻繁按「跳！」在跳台間躍起踩頭
    if (step % (2 + (i % 2)) === 0) {
      await tap(page, 'btn-action').catch(() => {})
    }

    step++
    await sleep(240 + (i % 4) * 55 + Math.random() * 140)
  }

  if (down) {
    await moveStick(page, 'pointerup', 0, 0)
  }
}

export default bot
