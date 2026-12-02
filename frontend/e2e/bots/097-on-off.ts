import { roundOver, sleep, tap, type Bot } from '../helpers'

const TILES = ['red', 'blue', 'green', 'yellow']

// 開關手與挑戰者的按鈕 id 相同，隨機點一塊即可；index 越後面反應越慢，有些輪會來不及選（被放到隨機地板）
const bot: Bot = async (page, i) => {
  await sleep(150 + i * 100)
  while (!(await roundOver(page))) {
    const t = TILES[Math.floor(Math.random() * TILES.length)]
    await tap(page, `btn-${t}`).catch(() => {})
    await sleep(300 + i * 150 + Math.random() * 700)
  }
}
export default bot
