import { roundOver, sleep, tap, type Bot } from '../helpers'

const bot: Bot = async (page, i) => {
  let left = i % 2 === 0
  const baseGap = 200 + (i % 6) * 50
  while (!(await roundOver(page))) {
    await tap(page, left ? 'btn-L' : 'btn-R').catch(() => {})
    left = !left
    await sleep(baseGap + Math.random() * 120)
  }
}
export default bot
