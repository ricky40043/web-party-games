import { roundOver, sleep, type Bot } from '../helpers'

// 看到 btn-* 就依 index 延遲後隨機點一個（剪線），直到回合結束
const bot: Bot = async (page, i) => {
  const delay = 500 + i * 300
  while (!(await roundOver(page))) {
    const btns = page.locator('[data-testid^="btn-"]')
    const n = await btns.count().catch(() => 0)
    if (n > 0) {
      await sleep(delay)
      await btns
        .nth(Math.floor(Math.random() * n))
        .dispatchEvent('pointerdown', { pointerId: 1, isPrimary: true, button: 0 }, { timeout: 1000 })
        .catch(() => {})
    }
    await sleep(300)
  }
}
export default bot
