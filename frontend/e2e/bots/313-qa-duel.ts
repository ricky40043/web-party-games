import { roundOver, sleep, tap, type Bot } from '../helpers'

// 你問我答對決 Bot：每題錯開 1.4s～2.6s 搶答，讓 4 人局在錄影前 12 秒內有完整搶答、閃電獎與揭曉節奏
const bot: Bot = async (page, i) => {
  const baseDelay = 1400 + (i % 4) * 320
  while (!(await roundOver(page))) {
    const opt0 = page.getByTestId('qa-opt-0')
    const ready = await opt0.isEnabled().catch(() => false)
    if (ready) {
      const jitter = Math.floor(Math.random() * 240)
      await sleep(baseDelay + jitter)
      if (await roundOver(page)) break
      const stillReady = await opt0.isEnabled().catch(() => false)
      if (stillReady) {
        const pick = Math.floor(Math.random() * 4)
        await tap(page, `qa-opt-${pick}`).catch(() => {})
      }
    }
    await sleep(300)
  }
}

export default bot
