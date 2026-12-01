import { roundOver, sleep, tap, type Bot } from '../helpers'

// 讀手機提示判斷新一輪開始（「第 N 輪計時開始」），依 index 在 4～9 秒後按一次，誤差各不相同
const bot: Bot = async (page, i) => {
  const delay = 4000 + ((i * 700) % 5001)
  let handled = ''
  while (!(await roundOver(page))) {
    const prompt = (await page.getByTestId('controller-prompt').textContent({ timeout: 500 }).catch(() => '')) ?? ''
    const m = prompt.match(/第 (\d+) 輪計時開始/)
    if (m && m[1] !== handled) {
      handled = m[1]
      await sleep(delay)
      if (await roundOver(page)) break
      await tap(page, 'btn-main').catch(() => {})
    }
    await sleep(100)
  }
}
export default bot
