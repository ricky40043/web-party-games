import { roundOver, sleep, type Bot } from '../helpers'

// 按住蓄力 150～500ms 後放開（依 index 不同 → 力道不同，名次就有差異）
const bot: Bot = async (page, i) => {
  const holdMs = 150 + ((i * 50) % 351)
  while (!(await roundOver(page))) {
    try {
      const toggle = page.getByTestId('toggle-fallback')
      if ((await toggle.count()) > 0 && (await toggle.textContent())?.includes('改用按鍵操作')) await toggle.click()
      const btn = page.getByTestId('btn-swing')
      if ((await btn.count()) === 0) {
        await sleep(200)
        continue
      }
      await btn.dispatchEvent('pointerdown', { pointerId: 1, isPrimary: true, button: 0 })
      await sleep(holdMs)
      await btn.dispatchEvent('pointerup', { pointerId: 1, isPrimary: true, button: 0 })
    } catch {
      // 頁面切換中，下一輪再試
    }
    await sleep(120)
  }
}
export default bot
