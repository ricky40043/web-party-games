import { roundOver, sleep, tap, type Bot } from '../helpers'

// 機器人看不到大螢幕：每 0.3～0.6 秒隨機點一格（index 越小越勤快，名次才有差異）
const bot: Bot = async (page, i) => {
  while (!(await roundOver(page))) {
    const cells = await page
      .locator('[data-testid^="cell-"]')
      .count()
      .catch(() => 0)
    if (cells > 0) await tap(page, `cell-${Math.floor(Math.random() * cells)}`).catch(() => {})
    await sleep(300 + Math.min(300, i * 40 + Math.random() * 60))
  }
}
export default bot
