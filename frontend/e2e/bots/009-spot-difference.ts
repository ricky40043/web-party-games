import { roundOver, sleep, tap, type Bot } from '../helpers'

// 亂點格子；玩家 i 的間隔 0.8～2 秒不等，越前面點越快、猜中機會越多
const bot: Bot = async (page, i) => {
  const gap = 800 + (i % 8) * 170
  while (!(await roundOver(page))) {
    await tap(page, `cell-${Math.floor(Math.random() * 24)}`).catch(() => {})
    await sleep(gap)
  }
}
export default bot
