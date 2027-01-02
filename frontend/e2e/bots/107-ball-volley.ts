import { roundOver, sleep, type Bot } from '../helpers'

/** 無頭瀏覽器沒有感測器：控制器應已是替代模式，若還顯示「改用按鍵操作」才點 */
async function ensureFallback(page: Parameters<Bot>[0]) {
  const t = page.getByTestId('toggle-fallback')
  if ((await t.count()) && ((await t.textContent()) ?? '').includes('改用按鍵操作')) await t.click().catch(() => {})
}

// 每顆球只能揮一次、太早就作廢，亂揮幾乎打不到球。跟真人一樣等手機喊「快揮！」才按住蓄力、放開出手，
// 每人按住時間不同（力道不同）；約四分之一的球反應不及，才會有人得分。球不是自己的就偶爾空揮。
const bot: Bot = async (page, i) => {
  const hold = 90 + (i % 4) * 50
  const swing = async () => {
    const btn = page.getByTestId('btn-swing')
    await btn.dispatchEvent('pointerdown', { pointerId: 1, isPrimary: true, button: 0 }, { timeout: 1000 }).catch(() => {})
    await sleep(hold)
    await btn.dispatchEvent('pointerup', { pointerId: 1, isPrimary: true, button: 0 }, { timeout: 1000 }).catch(() => {})
  }
  const prompt = async () =>
    (await page
      .getByTestId('controller-prompt')
      .textContent({ timeout: 1000 })
      .catch(() => '')) ?? ''
  let nextIdle = Date.now() + 1500 + i * 400
  while (!(await roundOver(page))) {
    await ensureFallback(page)
    const text = await prompt()
    if (text.includes('快揮！') && !text.includes('等手機喊')) {
      if (Math.random() < 0.76) await swing()
      for (let n = 0; n < 15 && (await prompt()) === text; n++) await sleep(80) // 同一顆球不重複揮
    } else if (text.includes('那邊') && Date.now() > nextIdle) {
      await swing()
      nextIdle = Date.now() + 5000 + i * 300
    }
    await sleep(60)
  }
}
export default bot
