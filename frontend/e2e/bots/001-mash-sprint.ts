import { roundOver, sleep, tap, type Bot } from '../helpers'

// 玩家 i 的連打間隔不同，名次就可預期：0 號最快
const bot: Bot = async (page, i) => {
  const gap = 60 + i * 15
  while (!(await roundOver(page))) {
    await tap(page, 'btn-main').catch(() => {})
    await sleep(gap)
  }
}
export default bot
