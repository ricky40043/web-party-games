import { roundOver, sleep, type Bot } from '../helpers'

// 看到還能剪的線就等一下再隨機點一條，直到回合結束；罰停或已剪錯的線在手機上會變淡（opacity-35），不去點。
// 剪過的人下次多讓一下隊友，不然每次都是最快的幾個人剪，其他人整局沒有動作。
const bot: Bot = async (page, i) => {
  let cuts = 0
  while (!(await roundOver(page))) {
    const btns = page.locator('[data-testid^="btn-"]:not(.opacity-35)')
    if (await btns.count().catch(() => 0)) {
      await sleep(400 + (i % 4) * 200 + Math.min(cuts, 3) * 900 + Math.random() * 300)
      const n = await btns.count().catch(() => 0) // 等的時候隊友可能剪錯而罰停
      if (n) {
        await btns
          .nth(Math.floor(Math.random() * n))
          .dispatchEvent('pointerdown', { pointerId: 1, isPrimary: true, button: 0 }, { timeout: 1000 })
          .catch(() => {})
        cuts++
      }
    }
    await sleep(300)
  }
}
export default bot
