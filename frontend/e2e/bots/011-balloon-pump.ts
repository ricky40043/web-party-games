import { roundOver, sleep, tap, type Bot } from '../helpers'

// 玩家 i 打 15～30 下就停手（每下 2～4%），有人太少、有人剛好、有人可能打爆
const bot: Bot = async (page, i) => {
  const target = 15 + ((i * 5) % 16)
  let pumps = 0
  // 等遊戲開始（手機提示出現）才開始數，倒數時按的不算
  while (!(await roundOver(page))) {
    const prompt = await page.getByTestId('controller-prompt').textContent({ timeout: 500 }).catch(() => '')
    if (prompt?.includes('停手')) break
    await sleep(200)
  }
  while (!(await roundOver(page))) {
    if (pumps < target) {
      await tap(page, 'btn-main')
        .then(() => pumps++)
        .catch(() => {})
      await sleep(150 + i * 10)
    } else {
      await sleep(300)
    }
  }
}
export default bot
