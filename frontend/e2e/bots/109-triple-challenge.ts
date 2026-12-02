import { roundOver, sleep, tap, type Bot } from '../helpers'

// 三關的按鈕每關都會換：看到 btn-* 就依 index 延遲後隨機點一個，直到回合結束
const bot: Bot = async (page, i) => {
  while (!(await roundOver(page))) {
    const ids = await page
      .locator('[data-testid^="btn-"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid') ?? ''))
      .catch(() => [] as string[])
    if (ids.length) {
      await sleep(150 + i * 120)
      const id = ids[Math.floor(Math.random() * ids.length)]
      await tap(page, id).catch(() => {})
    }
    await sleep(250)
  }
}
export default bot
