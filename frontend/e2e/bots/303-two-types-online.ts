import { roundOver, sleep, type Bot } from '../helpers'

/** 2種人連線版：節奏性間隔約 1.2–2.2 秒點選 A / B，確保開局 12 秒內持續有真實輸入且不會瞬間結束全部回合 */
const bot: Bot = async (page, index) => {
  // 依玩家序號微幅錯開首輪點擊時機，讓大螢幕呈現「1/4 → 2/4 → … → 揭曉」的動態進度
  await sleep(600 + index * 550)

  let step = 0
  while (!(await roundOver(page))) {
    const choiceA = page.getByTestId('tt-choice-a')
    const choiceB = page.getByTestId('tt-choice-b')

    const canChooseA = await choiceA.isEnabled({ timeout: 400 }).catch(() => false)
    if (canChooseA) {
      await sleep(1200 + ((index * 317 + step * 421) % 1000))
      if (await roundOver(page)) break
      const pickA = (index + step) % 2 === 0
      const target = pickA ? choiceA : choiceB
      await target.click({ timeout: 800 }).catch(() => {})
      step++
      await sleep(500)
      continue
    }

    await sleep(450)
  }
}

export default bot
