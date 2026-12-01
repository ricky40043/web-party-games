import { roundOver, sleep, tap, type Bot } from '../helpers'

// 亂點 2×2 圖塊；玩家 i 的間隔 0.4～1 秒不等，越前面點越快、轉正的機會越多
const bot: Bot = async (page, i) => {
  const gap = 400 + (i % 8) * 85
  while (!(await roundOver(page))) {
    await tap(page, `cell-${Math.floor(Math.random() * 4)}`).catch(() => {})
    await sleep(gap)
  }
}
export default bot
