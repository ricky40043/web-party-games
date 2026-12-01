import { roundOver, sleep, tap, type Bot } from '../helpers'

// 玩家 i 每 0.5～1.2 秒按一次（index 越大越慢），放下位置不同、層數與倒塌時機就有差異
const bot: Bot = async (page, i) => {
  const gap = 500 + (i % 8) * 100
  while (!(await roundOver(page))) {
    await tap(page, 'btn-main').catch(() => {})
    await sleep(gap)
  }
}
export default bot
