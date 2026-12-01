import { roundOver, sleep, tap, type Bot } from '../helpers'

// 玩家 i 每 0.6～1.4 秒按一次（不看繩子），節奏對不上的人很快就會被絆倒，名次自然拉開
const bot: Bot = async (page, i) => {
  const gap = 600 + Math.round(((i % 8) * 800) / 7)
  while (!(await roundOver(page))) {
    await tap(page, 'btn-main').catch(() => {})
    await sleep(gap)
  }
}
export default bot
