import { roundOver, sleep, tap, type Bot } from '../helpers'

// 亂按四色燈（大概很快就出局，重點是流程能跑完）；不同 index 間隔不同
const bot: Bot = async (page, i) => {
  const ids = ['btn-r', 'btn-g', 'btn-b', 'btn-y']
  while (!(await roundOver(page))) {
    await tap(page, ids[Math.floor(Math.random() * ids.length)]).catch(() => {})
    await sleep(250 + i * 60 + Math.random() * 200)
  }
}
export default bot
