import type { Page } from '@playwright/test'
import { roundOver, sleep, type Bot } from '../helpers'

const STEPS = 36 // 每圈幾步（每步 10°，遠小於控制器的單步上限）

/** 讀控制器把手的位置；mouse 事件有沒有生效就看它有沒有動 */
async function handleStyle(page: Page) {
  return page
    .getByTestId('crank')
    .locator('> div')
    .nth(1)
    .getAttribute('style')
    .catch(() => null)
}

/** 用 page.mouse 繞一圈；verify 時回傳半圈時把手有沒有跟著動 */
async function mouseCircle(page: Page, rps: number, verify: boolean) {
  const box = await page.getByTestId('crank').boundingBox()
  if (!box) return true
  const before = verify ? await handleStyle(page) : null
  let moved = true
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  const r = box.width * 0.35
  const gap = 1000 / (rps * STEPS)
  await page.mouse.move(cx + r, cy)
  await page.mouse.down()
  for (let k = 1; k <= STEPS; k++) {
    const a = (k / STEPS) * Math.PI * 2 // 螢幕座標 y 向下，角度遞增 = 順時針
    await page.mouse.move(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
    await sleep(gap)
    if (verify && k === STEPS / 2) moved = (await handleStyle(page)) !== before
  }
  await page.mouse.up()
  return moved
}

/** 備案：直接在元素上派發 touch 的 pointer 事件繞一圈 */
async function dispatchCircle(page: Page, rps: number) {
  await page.getByTestId('crank').evaluate(
    async (el, { rps, steps }) => {
      const box = el.getBoundingClientRect()
      const cx = box.left + box.width / 2
      const cy = box.top + box.height / 2
      const r = box.width * 0.35
      const gap = 1000 / (rps * steps)
      const fire = (type: string, a: number) =>
        el.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerId: 1,
            isPrimary: true,
            pointerType: 'touch',
            buttons: type === 'pointerup' ? 0 : 1,
            clientX: cx + Math.cos(a) * r,
            clientY: cy + Math.sin(a) * r,
          }),
        )
      fire('pointerdown', 0)
      for (let k = 1; k <= steps; k++) {
        fire('pointermove', (k / steps) * Math.PI * 2)
        await new Promise((res) => setTimeout(res, gap))
      }
      fire('pointerup', 0)
    },
    { rps, steps: STEPS },
  )
}

// 玩家 i 轉的速度不同（0 號最快，約 3.4 圈/秒；7 號約 1.3 圈/秒），名次就可預期
const bot: Bot = async (page, i) => {
  const rps = 3.4 - i * 0.3
  let useMouse = true
  let checked = false
  while (!(await roundOver(page))) {
    if ((await page.getByTestId('crank').count().catch(() => 0)) === 0) {
      await sleep(200)
      continue
    }
    try {
      if (useMouse) {
        const moved = await mouseCircle(page, rps, !checked)
        checked = true
        // 把手沒動 = 行動裝置 context 沒把 mouse 轉成 pointer 事件，改用 dispatch
        if (!moved) useMouse = false
      } else {
        await dispatchCircle(page, rps)
      }
    } catch {
      await sleep(100)
    }
  }
}
export default bot
