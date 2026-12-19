import { roundOver, sleep, tap, type Bot } from '../helpers'

const ANGLES = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]

/** 炸彈超人：推動搖桿在格子走廊間移動、週期性放置炸彈並轉向撤離 */
const bot: Bot = async (page, index) => {
  let step = index
  while (!(await roundOver(page))) {
    const joy = page.getByTestId('joystick')
    const box = await joy.boundingBox().catch(() => null)
    if (box && box.width > 20 && box.height > 20) {
      const cx = box.x + box.width / 2
      const cy = box.y + box.height / 2
      const r = Math.min(box.width, box.height) * 0.4
      const angle = ANGLES[(step + index) % ANGLES.length]
      await page.mouse.move(cx, cy).catch(() => {})
      await page.mouse.down().catch(() => {})
      await page.mouse.move(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r, { steps: 4 }).catch(() => {})
      await sleep(360 + ((step * 53 + index * 41) % 220))
      await page.mouse.up().catch(() => {})
    }

    if (step % 2 === 0) {
      await tap(page, 'btn-action').catch(() => {})
    }
    step++
    await sleep(140 + (index % 3) * 40)
  }
}

export default bot
