import { roundOver, sleep, tap, type Bot } from '../helpers'

/** 無頭瀏覽器沒有感測器：控制器應已是替代模式，若還顯示「改用按鍵操作」才點 */
async function ensureFallback(page: Parameters<Bot>[0]) {
  const t = page.getByTestId('toggle-fallback')
  if ((await t.count()) && ((await t.textContent()) ?? '').includes('改用按鍵操作')) await t.click().catch(() => {})
}

// 每人連打的次數不同（替代操作每下 +4.4 壓力），打完就停手：
// 少打的壓力低、中間的落在高區、打太多的會爆開，名次因此有差異
const bot: Bot = async (page, i) => {
  await ensureFallback(page)
  await sleep(3500 + 9000) // 等倒數結束後再晚一點搖，減少自然洩壓
  const taps = 12 + i * 2
  for (let n = 0; n < taps && !(await roundOver(page)); n++) {
    await ensureFallback(page)
    await tap(page, 'btn-shake').catch(() => {})
    await sleep(110)
  }
  while (!(await roundOver(page))) await sleep(300)
}
export default bot
