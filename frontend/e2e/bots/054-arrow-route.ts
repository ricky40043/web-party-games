import { roundOver, sleep, tap, type Bot } from '../helpers'

// 機器人看不到迷宮：每 0.35～0.7 秒隨機按一個方向。index 小的稍微偏向右、下（出口在右下角），名次才有差異。
const bot: Bot = async (page, i) => {
  const ids = ['btn-up', 'btn-down', 'btn-left', 'btn-right']
  const bias = Math.max(0, 0.5 - i * 0.07)
  while (!(await roundOver(page))) {
    const id = Math.random() < bias ? (Math.random() < 0.5 ? 'btn-right' : 'btn-down') : ids[Math.floor(Math.random() * ids.length)]
    await tap(page, id).catch(() => {})
    await sleep(350 + Math.random() * 350)
  }
}
export default bot
