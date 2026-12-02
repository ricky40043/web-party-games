import { roundOver, sleep, tap, type Bot } from '../helpers'

// 交替點擊 btn-jump（跳躍）與 btn-slide（滑行），不同玩家微調間隔讓名次有差異
const bot: Bot = async (page, i) => {
  let step = i
  await sleep(180 + i * 110)
  while (!(await roundOver(page))) {
    const id = step % 2 === 0 ? 'btn-jump' : 'btn-slide'
    await tap(page, id).catch(() => {})
    step += 1
    await sleep(420 + ((i * 73) % 240) + Math.floor(Math.random() * 180))
  }
}

export default bot
