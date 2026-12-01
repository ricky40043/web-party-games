import { roundOver, sleep, tap, type Bot } from '../helpers'

// 按住 600～1400ms（依 index）再放開，重複到回合結束；不同時長命中綠區的機會不同
const bot: Bot = async (page, i) => {
  const hold = 600 + ((i * 115) % 801)
  while (!(await roundOver(page))) {
    await tap(page, 'btn-hold').catch(() => {})
    await sleep(hold)
    await page
      .getByTestId('btn-hold')
      .dispatchEvent('pointerup', { pointerId: 1, isPrimary: true, button: 0 })
      .catch(() => {})
    await sleep(300)
  }
}
export default bot
