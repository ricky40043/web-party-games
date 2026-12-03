import { roundOver, sleep, tap, type Bot } from '../helpers'

// 剛好停在崖邊約需按住 2.83 秒；依 index 錯開按住時長：
// 0～3 號停在 66～94 m（越後面越近），4 號以後超過臨界點會掉下去
const bot: Bot = async (page, i) => {
  const holdMs = 2300 + (i % 8) * 150
  // 等主畫面開始（start 時會送出含「只有一次」的提示）
  while (!(await roundOver(page))) {
    const prompt = await page
      .getByTestId('controller-prompt')
      .textContent({ timeout: 500 })
      .catch(() => '')
    if (prompt?.includes('只有一次')) break
    await sleep(150)
  }
  if (await roundOver(page)) return
  // 依序發車，讓擷取片段能看到加速、煞車與靠近崖邊的差異。
  await sleep(200 + (i % 4) * 1000)
  await tap(page, 'btn-hold').catch(() => {})
  await sleep(holdMs)
  await page
    .getByTestId('btn-hold')
    .dispatchEvent('pointerup', { pointerId: 1, isPrimary: true, button: 0 }, { timeout: 1000 })
    .catch(() => {})
  while (!(await roundOver(page))) await sleep(300)
}
export default bot
