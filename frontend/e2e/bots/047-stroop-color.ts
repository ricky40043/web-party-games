import { roundOver, sleep, tap, type Bot } from '../helpers'

// 留出讀題時間，再透過手機按鈕作答。錯開玩家速度，讓答對及中陷阱的回饋都能看清楚。
const bot: Bot = async (page, index) => {
  const buttons = page.locator('[data-testid^="btn-"]:not(.opacity-35)')
  while (!(await roundOver(page))) {
    if (await buttons.count()) {
      await sleep(700 + index * 210)
      const ids = await buttons.evaluateAll(elements => elements.map(element => element.getAttribute('data-testid') ?? ''))
      if (ids.length) await tap(page, ids[Math.floor(Math.random() * ids.length)]).catch(() => {})
    }
    await sleep(130)
  }
}
export default bot
