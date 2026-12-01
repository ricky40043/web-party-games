import { roundOver, sleep, tap, type Bot } from '../helpers'

// 作答期手機上才有 btn-0、btn-1…；每題只點一次，等按鈕消失（公布／下一題）再重來。
// 不同 index 反應速度與選法不同：0 號固定選第一個、其餘依題號輪流選，名次自然有差異。
const bot: Bot = async (page, i) => {
  let tapped = false
  let question = 0
  while (!(await roundOver(page))) {
    const n = await page
      .locator('[data-testid^="btn-"]')
      .count()
      .catch(() => 0)
    if (n === 0) {
      if (tapped) question++
      tapped = false
    } else if (!tapped) {
      await sleep(300 + i * 250)
      const pick = i === 0 ? 0 : (i + question) % n
      await tap(page, `btn-${pick}`).catch(() => {})
      tapped = true
    }
    await sleep(150)
  }
}
export default bot
