import { roundOver, sleep, tap, type Bot } from '../helpers'

// 每 0.25～0.6 秒隨機按一下切／攪／翻；index 越小越常按，名次會有差異
const bot: Bot = async (page, i) => {
  const min = 250 + (i % 8) * 25
  while (!(await roundOver(page))) {
    const lane = Math.floor(Math.random() * 3)
    await tap(page, `lane-${lane}`).catch(() => {})
    await sleep(min + Math.random() * (600 - min))
  }
}
export default bot
