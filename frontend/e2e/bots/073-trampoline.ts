import { roundOver, sleep, tap, type Bot } from '../helpers'

// 操作單鍵 btn-main；不同玩家 index 使用不同的按鍵節奏間隔，使彈跳高度與分數自然拉開
const bot: Bot = async (page, i) => {
  const initialDelay = 350 + (i % 8) * 110
  const gap = 820 + Math.round(((i % 8) * 980) / 7)
  await sleep(initialDelay)
  while (!(await roundOver(page))) {
    await tap(page, 'btn-main').catch(() => {})
    await sleep(gap)
  }
}

export default bot
