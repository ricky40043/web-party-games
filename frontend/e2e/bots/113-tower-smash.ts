import { roundOver, sleep, tap, type Bot } from '../helpers'

const bot: Bot = async (page, i) => {
  while (!(await roundOver(page))) {
    await tap(page, 'btn-main').catch(() => {})
    await sleep(90 + i * 26)
  }
}
export default bot
