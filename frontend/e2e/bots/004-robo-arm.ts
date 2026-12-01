import { roundOver, sleep, tap, type Bot } from '../helpers'

// 體感遊戲：無頭瀏覽器沒有感測器，控制器通常已自動切到按鍵；若還看得到「改用按鍵操作」就點一下。
// 玩家 i 的連打間隔不同：0 號最快、越後面越慢，最後名次就有差異
const bot: Bot = async (page, i) => {
  const toggle = page.getByTestId('toggle-fallback')
  try {
    if ((await toggle.count()) > 0 && (await toggle.textContent())?.includes('改用按鍵操作')) await toggle.click()
  } catch {
    // 沒有切換鈕就直接開始
  }
  const gap = 70 + i * 45
  while (!(await roundOver(page))) {
    await tap(page, 'btn-shake').catch(() => {})
    await sleep(gap)
  }
}
export default bot
