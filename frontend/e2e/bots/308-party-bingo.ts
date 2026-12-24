import { roundOver, sleep, type Bot } from '../helpers'

const bot: Bot = async (page, index) => {
  await sleep(220 + index * 240)
  let shuffled = false
  let lastWishAt = 0

  while (!(await roundOver(page))) {
    // 開局尚未開出第 1 球時，每位玩家先重洗一次卡片產生真實互動
    if (!shuffled) {
      const shuffleBtn = page.getByTestId('bingo-shuffle')
      if ((await shuffleBtn.count()) > 0 && (await shuffleBtn.isVisible().catch(() => false))) {
        await shuffleBtn.click({ timeout: 500 }).catch(() => {})
        shuffled = true
        await sleep(320)
        continue
      }
      shuffled = true
    }

    // 逐一劃記所有已開出且尚未標記的格子
    const callable = page.locator('[data-callable="true"]')
    const count = await callable.count().catch(() => 0)
    if (count > 0) {
      for (let i = 0; i < count; i++) {
        if (await roundOver(page)) return
        await page.locator('[data-callable="true"]').first().click({ timeout: 500 }).catch(() => {})
        await sleep(220)
      }
      await sleep(450 + index * 60)
      continue
    }

    // 若暫時沒有可劃記格子，隔幾秒許願想喊一格未開號碼，保持活躍互動
    const now = Date.now()
    if (now - lastWishAt > 3200 + index * 450) {
      const uncalled = page.locator('[data-called="false"][data-marked="false"]')
      const uCount = await uncalled.count().catch(() => 0)
      if (uCount > 0) {
        const pick = (index * 3 + Math.floor(now / 1000)) % uCount
        await uncalled.nth(pick).click({ timeout: 500 }).catch(() => {})
        lastWishAt = now
      }
    }

    await sleep(750 + index * 70)
  }
}

export default bot
