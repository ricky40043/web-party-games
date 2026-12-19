import { roundOver, sleep, type Bot } from '../helpers'

/** 雪球大亂鬥：左搖桿走位，右邊按住蓄力、往後（左）拉瞄準綠衣，放開丟出 */
const bot: Bot = async (page, index) => {
  let step = index
  while (!(await roundOver(page))) {
    const joy = page.getByTestId('joystick')
    const jbox = await joy.boundingBox().catch(() => null)
    if (jbox && jbox.width > 20 && jbox.height > 20) {
      const angle = ((step++ * 67 + index * 90) % 360) * (Math.PI / 180)
      const jx = jbox.x + jbox.width / 2
      const jy = jbox.y + jbox.height / 2
      const r = Math.min(jbox.width, jbox.height) * 0.36
      await page.mouse.move(jx, jy).catch(() => {})
      await page.mouse.down().catch(() => {})
      await page.mouse.move(jx + Math.cos(angle) * r, jy + Math.sin(angle) * r, { steps: 3 }).catch(() => {})
      await sleep(160)
      await page.mouse.up().catch(() => {})
    }

    const sling = page.getByTestId('snow-sling')
    const box = await sling.boundingBox().catch(() => null)
    if (box && box.width > 20 && box.height > 20) {
      const cx = box.x + box.width / 2
      const cy = box.y + box.height / 2
      const pullX = -(34 + (step % 3) * 16)
      const pullY = Math.sin(step * 1.1) * 28
      await page.mouse.move(cx, cy).catch(() => {})
      await page.mouse.down().catch(() => {})
      await page.mouse.move(cx + pullX, cy + pullY, { steps: 4 }).catch(() => {})
      await sleep(350 + (step % 4) * 220)
      await page.mouse.up().catch(() => {})
    }
    await sleep(140 + (index % 3) * 35)
  }
}

export default bot
