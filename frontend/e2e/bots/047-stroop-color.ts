import { roundOver, sleep, tap, type Bot } from '../helpers'

// 看到顏色按鈕就依 index 延遲後隨機點一個（每題 3～5 秒，延遲要短）
const bot: Bot = async (page, i) => {
  while (!(await roundOver(page))) {
    const ids = await page
      .locator('[data-testid^="btn-"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid') ?? ''))
      .catch(() => [] as string[])
    if (ids.length) {
      await sleep(100 + i * 150)
      const id = ids[Math.floor(Math.random() * ids.length)]
      await tap(page, id).catch(() => {})
    }
    await sleep(250)
  }
}
export default bot
