import { roundOver, sleep, tap, type Bot } from '../helpers'

// 機器人看不到燈號：依 index 用不同節奏一直按，有的連按、有的按一陣停一陣，總會有人被紅燈罰回起點
const bot: Bot = async (page, i) => {
  const gap = 110 + i * 35
  const burst = 4 + (i % 4) * 3 // 連按幾下後休息
  const rest = 200 + (i % 3) * 400
  let n = 0
  while (!(await roundOver(page))) {
    await tap(page, 'btn-main').catch(() => {})
    n++
    await sleep(n % burst === 0 ? rest : gap)
  }
}
export default bot
