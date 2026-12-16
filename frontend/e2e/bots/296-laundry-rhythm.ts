import { roundOver, sleep, type Bot } from '../helpers'

/** 泡泡洗衣舞會：跳過開局校正後，依節奏點擊 8 方向滾筒外圈並適時搖晃 */
const bot: Bot = async (page, index) => {
  let step = index
  while (!(await roundOver(page))) {
    const skip = page.getByTestId('laundry-cal-skip')
    if (await skip.isVisible().catch(() => false)) {
      await skip.click({ timeout: 800 }).catch(() => {})
      await sleep(180)
      continue
    }
    const ring = page.getByTestId('laundry-ring')
    const box = await ring.boundingBox().catch(() => null)
    if (box && box.width > 20 && box.height > 20) {
      const lane = step++ % 8
      const angle = ((lane * 45 - 67.5) * Math.PI) / 180
      const r = Math.min(box.width, box.height) * 0.41
      const x = box.x + box.width / 2 + Math.cos(angle) * r
      const y = box.y + box.height / 2 + Math.sin(angle) * r
      await page.mouse.move(x, y).catch(() => {})
      await page.mouse.down().catch(() => {})
      await sleep(45)
      await page.mouse.up().catch(() => {})
    }
    await sleep(190 + (index % 4) * 35)
  }
}

export default bot
