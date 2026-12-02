import type { Page } from '@playwright/test'
import { roundOver, sleep, type Bot } from '../helpers'

async function dispatchStick(
  page: Page,
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  dx: number,
  dy = 0,
) {
  const pad = page.getByTestId('joystick')
  const box = await pad.boundingBox({ timeout: 1000 }).catch(() => null)
  if (!box) return false
  const clientX = box.x + box.width / 2 + (dx * box.width) / 2
  const clientY = box.y + box.height / 2 + (dy * box.height) / 2
  await pad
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

// 雪橇衝崖：每輪先往右推搖桿加速下滑，再往左拉煞車試圖停在懸崖邊緣。
// 不同 index 採不同加速時長，讓玩家自然產生高低分與偶爾墜崖的勝負差異。
const bot: Bot = async (page, i) => {
  let down = false

  while (!(await roundOver(page))) {
    // 1. 往右推加速
    const pushStrength = 0.72 + (i % 4) * 0.08
    const pushMs = 950 + (i % 5) * 160 + Math.floor(Math.random() * 140)
    down = await dispatchStick(page, 'pointerdown', pushStrength, 0)
    if (!down) {
      await sleep(250)
      continue
    }

    const pushSteps = Math.max(2, Math.round(pushMs / 250))
    for (let s = 0; s < pushSteps; s++) {
      if (await roundOver(page)) break
      await dispatchStick(page, 'pointermove', pushStrength, 0)
      await sleep(250)
    }
    if (await roundOver(page)) break

    // 2. 往左拉煞車減速停穩
    for (let s = 0; s < 5; s++) {
      if (await roundOver(page)) break
      await dispatchStick(page, 'pointermove', -0.92, 0)
      await sleep(240)
    }

    // 3. 放開搖桿等待結算與下一輪開始
    await dispatchStick(page, 'pointerup', 0, 0)
    down = false
    await sleep(1250)
  }

  if (down) {
    await dispatchStick(page, 'pointerup', 0, 0)
  }
}

export default bot
