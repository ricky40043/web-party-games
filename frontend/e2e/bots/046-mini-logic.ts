import { roundOver, sleep, tap, type Bot } from '../helpers'

// 看到 1/2/3 按鈕就依 index 延遲後隨機點一個；不同 index 反應速度不同，名次才有差異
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
