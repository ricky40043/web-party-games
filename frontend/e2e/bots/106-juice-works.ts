import { roundOver, sleep, tap, type Bot } from '../helpers'

// 看到自己站的按鈕就隨機點一顆；不同 index 反應速度不同，正確次數就有差異
const bot: Bot = async (page, i) => {
  while (!(await roundOver(page))) {
    const ids = await page
      .locator('[data-testid^="btn-"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid') ?? ''))
      .catch(() => [] as string[])
    if (ids.length) {
      await sleep(250 + i * 150)
      await tap(page, ids[Math.floor(Math.random() * ids.length)]).catch(() => {})
    }
    await sleep(200)
  }
}
export default bot
