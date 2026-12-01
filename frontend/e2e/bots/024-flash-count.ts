import { roundOver, sleep, tap, type Bot } from '../helpers'

// 看到數字按鈕就隨機選一個；不同 index 反應速度不同
const bot: Bot = async (page, i) => {
  while (!(await roundOver(page))) {
    const ids = await page
      .locator('[data-testid^="btn-"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid') ?? ''))
      .catch(() => [] as string[])
    if (ids.length) {
      await sleep(200 + i * 250)
      const id = ids[Math.floor(Math.random() * ids.length)]
      await tap(page, id).catch(() => {})
    }
    await sleep(300)
  }
}
export default bot
