import { roundOver, sleep, type Bot } from '../helpers'

/**
 * 311-ultimate-code Bot：
 * 輪到自己時停頓 ~1.4s，點選「隨機填數」填入公開合法區間數字，稍作展示後點「送出數字！」
 * 確保 12 秒內有多位玩家真實操作並產生多輪緊張縮圈。
 */
const bot: Bot = async (page, index) => {
  await sleep(300 + index * 90)
  while (!(await roundOver(page))) {
    const turnBanner = page.getByTestId('uc-turn-banner')
    const isMyTurn = await turnBanner.getAttribute('data-my-turn', { timeout: 400 }).catch(() => null)
    if (isMyTurn === 'true') {
      // 模擬真人思考節奏，避免 4 人局太快結束
      await sleep(1300 + (index % 3) * 140)
      if (await roundOver(page)) break

      const randomBtn = page.getByTestId('uc-random-safe')
      const stillMyTurn = await randomBtn.isVisible({ timeout: 300 }).catch(() => false)
      if (!stillMyTurn) continue

      await randomBtn.click({ timeout: 1000 }).catch(() => {})
      await sleep(260)
      if (await roundOver(page)) break

      const submitBtn = page.getByTestId('uc-submit')
      const enabled = await submitBtn.isEnabled({ timeout: 300 }).catch(() => false)
      if (enabled) {
        await submitBtn.click({ timeout: 1000 }).catch(() => {})
      }
      // 等待伺服器廣播切換下一回合
      await sleep(420)
      continue
    }
    await sleep(240 + (index % 4) * 35)
  }
}

export default bot
