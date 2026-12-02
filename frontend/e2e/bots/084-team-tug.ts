import { roundOver, sleep, tap, type Bot } from '../helpers'

/** 無頭瀏覽器沒有感測器：控制器應已是替代模式，若還顯示「改用按鍵操作」才點 */
async function ensureFallback(page: Parameters<Bot>[0]) {
  const t = page.getByTestId('toggle-fallback')
  if ((await t.count()) && ((await t.textContent()) ?? '').includes('改用按鍵操作')) await t.click().catch(() => {})
}

// 連打 btn-shake；index 越小打越快，兩隊力量就會有差
const bot: Bot = async (page, i) => {
  const gap = 90 + i * 25
  let n = 0
  while (!(await roundOver(page))) {
    if (n++ % 20 === 0) await ensureFallback(page)
    await tap(page, 'btn-shake').catch(() => {})
    await sleep(gap)
  }
}
export default bot
