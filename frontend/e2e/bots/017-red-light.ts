import { roundOver, sleep, tap, type Bot } from '../helpers'

// 機器人看不到燈號，只看手機提示：依 index 用不同節奏按，被罰（退回起點）就停一下再走。
// 一直按到最後的話，回合剛好在紅燈結束時會全員 0 步；所以最後幾秒確認自己有前進就收手，保住步數。
const HOLD_AFTER_MS = 22_000 // 局長 30 秒
const bot: Bot = async (page, i) => {
  const began = Date.now()
  const gap = 110 + i * 35
  const burst = 4 + (i % 4) * 3 // 連按幾下後休息
  const rest = 200 + (i % 3) * 400
  const penalized = async () =>
    !!(await page
      .getByTestId('controller-prompt')
      .textContent({ timeout: 1000 })
      .catch(() => ''))?.includes('退回起點')
  let n = 0
  while (!(await roundOver(page))) {
    if (Date.now() - began > HOLD_AFTER_MS) {
      for (let k = 0; k < 4 + (i % 4); k++) {
        await tap(page, 'btn-main').catch(() => {})
        await sleep(gap)
      }
      await sleep(500) // 等最後一下的結果傳回手機
      if (await penalized()) continue
      while (!(await roundOver(page))) await sleep(300)
      return
    }
    await tap(page, 'btn-main').catch(() => {})
    n++
    if (n % burst === 0) await sleep((await penalized()) ? 700 + i * 60 : rest)
    else await sleep(gap)
  }
}
export default bot
