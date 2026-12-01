import { roundOver, sleep, tap, type Bot } from '../helpers'

// 依 index 隨機交替左右砍；index 越小砍得越快，名次才有差異
const bot: Bot = async (page, i) => {
  const gap = 110 + i * 25
  while (!(await roundOver(page))) {
    await tap(page, Math.random() < 0.5 ? 'btn-L' : 'btn-R').catch(() => {})
    await sleep(gap + Math.random() * 40)
  }
}
export default bot
