import { roundOver, sleep, type Bot } from '../helpers'

/** 誰是臥底：偷看底牌 → 就緒 → 輪到自己停約 2.2 秒後發言完畢 → 投票階段匿名投給一名候選人 */
const bot: Bot = async (page, index) => {
  let peeked = false

  while (!(await roundOver(page))) {
    // 1. 先偷看底牌（保留打開狀態方便觀察）
    if (!peeked) {
      const peekBtn = page.getByTestId('spy-peek')
      if (await peekBtn.isVisible({ timeout: 300 }).catch(() => false)) {
        await sleep(400 + index * 350)
        await peekBtn.click({ timeout: 800 }).catch(() => {})
        peeked = true
        await sleep(900)
        continue
      }
    }

    // 2. 查看完底牌後按「我記住了！」就緒，錯開時間以免第 1 秒就直接跳過看牌階段
    const readyBtn = page.getByTestId('spy-ready')
    if (await readyBtn.isVisible({ timeout: 250 }).catch(() => false)) {
      if (await readyBtn.isEnabled({ timeout: 250 }).catch(() => false)) {
        await sleep(900 + index * 650)
        if (await roundOver(page)) break
        await readyBtn.click({ timeout: 800 }).catch(() => {})
        await sleep(450)
        continue
      }
    }

    // 3. 輪到自己發言時停約 2.2 秒再按「發言完畢」
    const doneBtn = page.getByTestId('spy-done-speaking')
    if (await doneBtn.isVisible({ timeout: 250 }).catch(() => false)) {
      if (await doneBtn.isEnabled({ timeout: 250 }).catch(() => false)) {
        await sleep(2200)
        if (await roundOver(page)) break
        await doneBtn.click({ timeout: 800 }).catch(() => {})
        await sleep(450)
        continue
      }
    }

    // 4. 投票階段：等待一下再點某位候選人
    const voteBtns = page.getByTestId('spy-vote-btn')
    const count = await voteBtns.count().catch(() => 0)
    if (count > 0) {
      const pickIdx = (index + 1) % count
      const btn = voteBtns.nth(pickIdx)
      if (await btn.isEnabled({ timeout: 250 }).catch(() => false)) {
        await sleep(1000 + index * 450)
        if (await roundOver(page)) break
        await btn.click({ timeout: 800 }).catch(() => {})
        await sleep(600)
        continue
      }
    }

    await sleep(350)
  }
}

export default bot
