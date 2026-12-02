import { roundOver, sleep, tap, type Bot } from '../helpers'

// 看到按鈕就隨機點一顆（含防禦）；不同 index 反應速度不同，傷害就有差異
const bot: Bot = async (page, i) => {
  while (!(await roundOver(page))) {
    const ids = await page
      .locator('[data-testid^="btn-"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid') ?? ''))
      .catch(() => [] as string[])
    if (ids.length) {
      await sleep(120 + i * 90)
      await tap(page, ids[Math.floor(Math.random() * ids.length)]).catch(() => {})
    }
    await sleep(150)
  }
}
export default bot
