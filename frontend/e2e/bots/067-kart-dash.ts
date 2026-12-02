import type { Page } from '@playwright/test'
import { roundOver, sleep, type Bot } from '../helpers'

/** 對 fallback 搖桿派發 touch pointer 事件；dx 右為正，dy 下為正（往上推為加速） */
async function fire(page: Page, type: 'pointerdown' | 'pointermove' | 'pointerup', dx: number, dy: number) {
  await page.getByTestId('joystick').evaluate(
    (el, { type, dx, dy }) => {
      const r = el.getBoundingClientRect()
      el.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          pointerType: 'touch',
          buttons: type === 'pointerup' ? 0 : 1,
          clientX: r.left + r.width / 2 + (dx * r.width) / 2,
          clientY: r.top + r.height / 2 + (dy * r.height) / 2,
        }),
      )
    },
    { type, dx, dy },
    { timeout: 1000 },
  )
}

/** 無頭瀏覽器沒有陀螺儀感測器，若尚未切換成搖桿則點擊切換 */
async function ensureFallback(page: Page) {
  const t = page.getByTestId('toggle-fallback')
  if ((await t.count().catch(() => 0)) && ((await t.textContent().catch(() => '')) ?? '').includes('改用按鍵操作')) {
    await t.click({ timeout: 1000 }).catch(() => {})
  }
}

// 順時針賽道節奏：交替直道加速與右彎轉向；不同玩家速度略有差異以產生分差
const bot: Bot = async (page, i) => {
  const throttle = Math.max(0.35, 0.92 - i * 0.08)
  let down = false
  let tick = 0
  while (!(await roundOver(page))) {
    if ((await page.getByTestId('joystick').count().catch(() => 0)) === 0) {
      await ensureFallback(page)
      await sleep(200)
      continue
    }
    // 模擬順時針橢圓賽道：3 拍直道加速 + 3 拍右轉過彎
    const phase = tick % 6
    const dx = phase < 3 ? 0.08 : 0.62 + (i % 2) * 0.08
    const dy = phase < 3 ? -throttle : -throttle * 0.35
    tick++
    try {
      if (!down) {
        await fire(page, 'pointerdown', 0, 0)
        down = true
      }
      await fire(page, 'pointermove', dx, dy)
    } catch {
      down = false
    }
    await sleep(320 + Math.random() * 140)
  }
  if (down) await fire(page, 'pointerup', 0, 0).catch(() => {})
}

export default bot
