import { roundOver, sleep, tap, type Bot } from '../helpers'

// 出現 btn-0～btn-3 就隨機點一個；不同 index 反應時間不同，搶答順序就有差異
const bot: Bot = async (page, i) => {
  const delay = 300 + i * 250
  while (!(await roundOver(page))) {
    const visible = await page
      .getByTestId('btn-0')
      .isVisible()
      .catch(() => false)
    if (visible) {
      await sleep(delay)
      await tap(page, `btn-${Math.floor(Math.random() * 4)}`).catch(() => {})
    }
    await sleep(400)
  }
}
export default bot
