import { roundOver, sleep, tap, type Bot } from '../helpers'

// 玩家 i 每 1～2 秒按一次（不看煙火），按到的時機不同，總分自然有差異
const bot: Bot = async (page, i) => {
  const gap = 1000 + Math.round(((i % 8) * 1000) / 7)
  while (!(await roundOver(page))) {
    await tap(page, 'btn-main').catch(() => {})
    await sleep(gap)
  }
}
export default bot
