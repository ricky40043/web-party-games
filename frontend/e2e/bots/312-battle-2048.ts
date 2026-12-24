import { roundOver, sleep, tap, type Bot } from '../helpers'

const DIRS = ['b2048-up', 'b2048-left', 'b2048-down', 'b2048-right'] as const

/** 多人 2048 競速：每 ~320ms 輪流按上下左右（各玩家錯開相位），卡死時自動重置盤面 */
const bot: Bot = async (page, index) => {
  let step = index
  // 稍微錯開各支手機起手時間，讓大螢幕盤面更繽紛
  await sleep((index % 4) * 75)
  while (!(await roundOver(page))) {
    const resetBtn = page.getByTestId('b2048-reset')
    const canReset = await resetBtn.isEnabled({ timeout: 250 }).catch(() => false)
    if (canReset) {
      await tap(page, 'b2048-reset').catch(() => {})
    } else {
      const target = DIRS[step % DIRS.length]
      step += 1
      await tap(page, target).catch(() => {})
    }
    await sleep(320)
  }
}

export default bot
