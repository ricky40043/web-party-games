import { roundOver, sleep, tap, type Bot } from '../helpers'

// 依 index 每 0.3～0.7 秒按一次左鍵放料，大約每 5 下改按右鍵蓋吐司；不同 index 節奏不同，名次會有差異
const bot: Bot = async (page, i) => {
  const gap = 300 + ((i % 8) * 400) / 7
  let n = 0
  while (!(await roundOver(page))) {
    n++
    await tap(page, n % 5 === 0 ? 'lane-1' : 'lane-0').catch(() => {})
    await sleep(gap)
  }
}
export default bot
