import { roundOver, sleep, tap, type Bot } from '../helpers'

/**
 * 讀手機上的提示：看到「🟢 按！」就按（index 越大反應越慢，有人會趕不上）；
 * 部分機器人偶爾會沉不住氣偷跑；讀不到提示時退回每 0.5～1.5 秒亂按一次。
 */
const bot: Bot = async (page, i) => {
  const react = 80 + i * 70
  const jumpy = i % 3 === 2 ? 0.02 : 0
  let lastGreen = ''
  let lastBlind = Date.now()
  while (!(await roundOver(page))) {
    const prompt = await page
      .getByTestId('controller-prompt')
      .textContent({ timeout: 300 })
      .catch(() => null)
    if (prompt === null) {
      if (Date.now() - lastBlind > 500 + Math.random() * 1000) {
        lastBlind = Date.now()
        await tap(page, 'btn-main').catch(() => {})
      }
    } else if (prompt.includes('🟢')) {
      // 同一個綠燈只按一次；提示換掉（結算）後才重設
      if (lastGreen !== 'pressed') {
        lastGreen = 'pressed'
        await sleep(react)
        await tap(page, 'btn-main').catch(() => {})
      }
    } else {
      lastGreen = ''
      if (prompt.includes('🔴') && Math.random() < jumpy) await tap(page, 'btn-main').catch(() => {})
    }
    await sleep(50)
  }
}
export default bot
