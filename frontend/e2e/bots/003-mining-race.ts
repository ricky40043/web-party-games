import { roundOver, sleep, tap, type Bot } from '../helpers'

// 交替敲左右；玩家 i 的間隔不同，0 號最快、挖得最深
const bot: Bot = async (page, i) => {
  const gap = 70 + i * 20
  let side: 'L' | 'R' = 'L'
  while (!(await roundOver(page))) {
    await tap(page, `btn-${side}`).catch(() => {})
    side = side === 'L' ? 'R' : 'L'
    await sleep(gap)
  }
}
export default bot
