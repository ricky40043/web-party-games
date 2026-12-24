import { roundOver, sleep, tap, type Bot } from '../helpers'

// 每題延遲約 1.5–3s（依玩家索引錯開），避免 4 人局太早秒揭曉，確保錄影 12s+ 內有多輪真實作答與揭曉動畫
const bot: Bot = async (page, index) => {
  while (!(await roundOver(page))) {
    const opt0 = page.getByTestId('tk-opt-0')
    const visible = await opt0.isVisible().catch(() => false)
    if (!visible) {
      await sleep(300)
      continue
    }
    const disabled = await opt0.isDisabled().catch(() => true)
    if (!disabled) {
      // 依玩家 index 延遲 1.5s ~ 3.0s 後點選答案
      const waitMs = 1500 + (index % 4) * 420 + Math.floor(Math.random() * 260)
      await sleep(waitMs)
      if (await roundOver(page)) break
      const stillEnabled = await opt0.isEnabled().catch(() => false)
      if (stillEnabled) {
        const pick = Math.floor(Math.random() * 4)
        await tap(page, `tk-opt-${pick}`).catch(() => {})
      }
    }
    await sleep(450)
  }
}

export default bot
