import { roundOver, sleep, tap, type Bot } from '../helpers'

// 無頭瀏覽器沒有感測器：有「改用按鍵操作」就切過去，之後連打搖晃替代鈕
const bot: Bot = async (page, i) => {
  const gap = 90 + i * 30
  while (!(await roundOver(page))) {
    if ((await page.getByTestId('btn-shake').count()) === 0) {
      const toggle = page.getByTestId('toggle-fallback')
      if ((await toggle.count()) > 0 && (await toggle.textContent().catch(() => ''))?.includes('改用按鍵操作')) {
        await toggle.click().catch(() => {})
      }
      await sleep(150)
      continue
    }
    await tap(page, 'btn-shake').catch(() => {})
    await sleep(gap + Math.random() * 30)
  }
}
export default bot
