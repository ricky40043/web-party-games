import { roundOver, sleep, type Bot } from '../helpers'

// 按住蓄力 400～700ms（替代操作 0.9 秒充滿 → 力道約 0.44～0.78，超過有效門檻 0.4）後放開；
// 每 0.5～1.2 秒揮一次，不同 index 的力道不同，傷害就有差異
const bot: Bot = async (page, i) => {
  const holdMs = 400 + ((i * 45) % 301)
  while (!(await roundOver(page))) {
    try {
      const toggle = page.getByTestId('toggle-fallback')
      if ((await toggle.count()) > 0 && (await toggle.textContent())?.includes('改用按鍵操作')) await toggle.click({ timeout: 1000 })
      const btn = page.getByTestId('btn-swing')
      if ((await btn.count()) === 0) {
        await sleep(200)
        continue
      }
      await btn.dispatchEvent('pointerdown', { pointerId: 1, isPrimary: true, button: 0 }, { timeout: 1000 })
      await sleep(holdMs)
      await btn.dispatchEvent('pointerup', { pointerId: 1, isPrimary: true, button: 0 }, { timeout: 1000 })
    } catch {
      // 頁面切換中，下一輪再試
    }
    await sleep(100 + Math.random() * 400)
  }
}
export default bot
