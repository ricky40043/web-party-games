import { roundOver, sleep, type Bot } from '../helpers'

/**
 * 309 限時記憶大挑戰 Bot：
 * - observing 階段安靜觀察倒數
 * - answering 階段隨機間隔後點擊四選一按鈕（mf-opt-0..3）
 *   第 1 題較快作答（0.5–1.1s），確保預設 10s 觀察後能在開局 12s 內送出真實 GAME_INPUT；
 *   後續題目採 1.2–2.2s 節奏，讓整局穩定錄製豐富動態畫面。
 */
const bot: Bot = async (page, index, host) => {
  let answeredKey = ''
  let questionCount = 0

  while (!(await roundOver(page))) {
    const phaseEl = host.locator('[data-mf-phase]').first()
    const phase = await phaseEl.getAttribute('data-mf-phase', { timeout: 600 }).catch(() => null)
    const round = await phaseEl.getAttribute('data-mf-round', { timeout: 600 }).catch(() => '')
    const qIdx = await phaseEl.getAttribute('data-mf-question', { timeout: 600 }).catch(() => '')
    const key = `${round}-${qIdx}`

    if (phase === 'answering' && key !== answeredKey) {
      const optCount = await page.getByTestId('mf-opt-0').count().catch(() => 0)
      if (optCount === 0) {
        await sleep(120)
        continue
      }
      // 第 1 題略早反應以確保 12 秒內多數玩家已送出真實 GAME_INPUT；後續維持 1.2–2.2s 節奏
      const delay = questionCount === 0 ? 500 + (index % 4) * 180 + Math.floor(Math.random() * 150) : 1200 + Math.floor(Math.random() * 1000)
      await sleep(delay)
      if (await roundOver(page)) break

      const choice = Math.floor(Math.random() * 4)
      const btn = page.getByTestId(`mf-opt-${choice}`)
      const enabled = await btn.isEnabled({ timeout: 500 }).catch(() => false)
      if (enabled) {
        await btn.click({ timeout: 1000 }).catch(() => {})
        answeredKey = key
        questionCount += 1
      }
      await sleep(180)
      continue
    }

    await sleep(150)
  }
}

export default bot
