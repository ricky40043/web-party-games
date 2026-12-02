import { roundOver, sleep, tap, type Bot } from '../helpers'

// 準星來回掃，機器人隨機時間按下鎖定；index 不同，按的節奏不同，落點分布就不同
const bot: Bot = async (page, i) => {
  await sleep(200 + i * 120)
  while (!(await roundOver(page))) {
    await tap(page, 'btn-main').catch(() => {})
    await sleep(500 + i * 90 + Math.random() * 1500)
  }
}
export default bot
