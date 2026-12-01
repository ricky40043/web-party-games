import { roundOver, sleep, tap, type Bot } from '../helpers'

// 每 0.3～1.5 秒（依 index）按一次；沒拿炸彈時控制器鎖住，按了也不會送出。反應越慢越容易被炸
const bot: Bot = async (page, i) => {
  const gap = 300 + ((i * 170) % 1201)
  while (!(await roundOver(page))) {
    await tap(page, 'btn-main').catch(() => {})
    await sleep(gap)
  }
}
export default bot
