import { roundOver, sleep, tap, type Bot } from '../helpers'

// 每 0.4～1 秒隨機點一格（25 格）；index 越大越慢，名次才有差異
const bot: Bot = async (page, i) => {
  while (!(await roundOver(page))) {
    await tap(page, `cell-${Math.floor(Math.random() * 25)}`).catch(() => {})
    await sleep(400 + Math.min(600, i * 60 + Math.random() * 300))
  }
}
export default bot
