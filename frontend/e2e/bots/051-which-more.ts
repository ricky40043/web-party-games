import { roundOver, sleep, tap, type Bot } from '../helpers'

// 看到 btn-left／btn-right（／btn-same） 就等一下（依 index 不同）再隨機點一個，直到回合結束
const bot: Bot = async (page, i) => {
  while (!(await roundOver(page))) {
    const ids = await page
      .locator('[data-testid^="btn-"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid') ?? ''))
      .catch(() => [] as string[])
    if (ids.length) {
      await sleep(200 + i * 250)
      await tap(page, ids[Math.floor(Math.random() * ids.length)]).catch(() => {})
    }
    await sleep(300)
  }
}
export default bot
