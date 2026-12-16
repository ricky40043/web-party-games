import { roundOver, sleep, type Bot } from '../helpers'

/** 星際節奏航行：進入觸控模式並點準備好了，隨後交替轉向與點擊判定外圈 */
const bot: Bot = async (page, index) => {
  let step = index
  while (!(await roundOver(page))) {
    const ready = page.getByTestId('voyage-ready')
    if (await ready.isVisible().catch(() => false)) {
      await ready.click({ timeout: 800 }).catch(() => {})
      await sleep(200)
      continue
    }
    const fallback = page.getByTestId('voyage-touch-fallback')
    if (await fallback.isVisible().catch(() => false)) {
      await fallback.click({ timeout: 800 }).catch(() => {})
      await sleep(150)
      continue
    }
    const canvas = page.getByTestId('voyage-canvas')
    const box = await canvas.boundingBox().catch(() => null)
    if (box && box.width > 20 && box.height > 20) {
      const side = step++ % 2 === 0 ? -1 : 1
      const x = box.x + box.width * (0.5 + side * 0.34)
      const y = box.y + box.height * 0.52
      await page.mouse.click(x, y).catch(() => {})
    }
    const slider = page.getByTestId('voyage-steering-slider')
    if (await slider.isVisible().catch(() => false)) {
      const val = String(Math.round(Math.sin((step + index) * 0.7) * 65))
      await slider.fill(val).catch(() => {})
    }
    await sleep(220 + (index % 4) * 40)
  }
}

export default bot
