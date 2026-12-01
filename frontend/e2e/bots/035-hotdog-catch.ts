import { roundOver, sleep, tap, type Bot } from '../helpers'

// 依 index 每 0.3～0.7 秒按一次，碰到的判定不同，名次就會有差異
const bot: Bot = async (page, i) => {
  const gap = 300 + ((i % 8) * 400) / 7
  while (!(await roundOver(page))) {
    await tap(page, 'lane-0').catch(() => {})
    await sleep(gap)
  }
}
export default bot
