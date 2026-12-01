import { roundOver, sleep, tap, type Bot } from '../helpers'

// 機器人沒有記憶：輪到自己（手機提示有「輪到你」）時隨機點格子；點到已翻開/已配對的格子會被忽略，
// 所以一直點到提示改變為止。index 越大點得越慢，翻得少、名次才有差異。
const bot: Bot = async (page, i) => {
  while (!(await roundOver(page))) {
    const prompt = await page
      .getByTestId('controller-prompt')
      .textContent({ timeout: 1000 })
      .catch(() => '')
    if (prompt?.includes('輪到你')) {
      await tap(page, `cell-${Math.floor(Math.random() * 20)}`).catch(() => {})
      await sleep(200 + i * 60 + Math.random() * 150)
    } else {
      await sleep(250)
    }
  }
}
export default bot
