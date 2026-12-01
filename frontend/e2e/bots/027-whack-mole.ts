import { roundOver, sleep, tap, type Bot } from '../helpers'

// 機器人看不到大螢幕：每 0.3～0.8 秒隨機打一個洞（index 越小越勤快，名次才有差異）
const bot: Bot = async (page, i) => {
  while (!(await roundOver(page))) {
    await tap(page, `btn-${Math.floor(Math.random() * 9)}`).catch(() => {})
    await sleep(300 + Math.min(500, i * 50 + Math.random() * 150))
  }
}
export default bot
