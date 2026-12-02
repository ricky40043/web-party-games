import type { Page } from '@playwright/test'
import { roundOver, sleep, type Bot } from '../helpers'

async function ensureFallback(page: Page) {
  const t = page.getByTestId('toggle-fallback')
  if ((await t.count().catch(() => 0)) && ((await t.textContent().catch(() => '')) ?? '').includes('改用按鍵操作')) {
    await t.click({ timeout: 1000 }).catch(() => {})
  }
}

async function dispatchStick(
  page: Page,
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  dx: number,
  dy: number,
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

// 太空接駁：交替「短推 → 輕微反推減速 → 放開漂浮」模擬太空低阻力微調，不同 index 具不同力度與節奏
const bot: Bot = async (page, i) => {
  const strength = Math.max(0.35, 0.85 - i * 0.06)
  let down = false
  let step = 0

  while (!(await roundOver(page))) {
    if ((await page.getByTestId('joystick').count().catch(() => 0)) === 0) {
      await ensureFallback(page)
      await sleep(200)
      continue
    }

    // 1. 往隨機或交替方向短促推進
    const angle = (step * 1.15 + i * 0.8 + (Math.random() - 0.5) * 0.8) % (Math.PI * 2)
    const dx = Math.cos(angle) * strength
    const dy = Math.sin(angle) * strength

    if (!down) {
      down = await dispatchStick(page, 'pointerdown', 0, 0)
      if (!down) {
        await sleep(200)
        continue
      }
    }
    await dispatchStick(page, 'pointermove', dx, dy)
    await sleep(280 + Math.random() * 240)
    if (await roundOver(page)) break

    // 2. 輕微反推煞車減速
    await dispatchStick(page, 'pointermove', -dx * 0.45, -dy * 0.45)
    await sleep(160 + Math.random() * 120)
    if (await roundOver(page)) break

    // 3. 放開漂浮嘗試穩停
    await dispatchStick(page, 'pointerup', 0, 0)
    down = false
    await sleep(350 + Math.random() * 200)
    step++
  }

  if (down) {
    await dispatchStick(page, 'pointerup', 0, 0)
  }
}

export default bot
