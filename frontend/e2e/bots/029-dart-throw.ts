import { roundOver, sleep, tap, type Bot } from '../helpers'

// 按住 600～2000ms（依 index）再放開，重複到回合結束；不同按住時長落點不同，名次就會有差異
const bot: Bot = async (page, i) => {
  const hold = 600 + ((i * 200) % 1401)
  while (!(await roundOver(page))) {
    await tap(page, 'btn-hold').catch(() => {})
    await sleep(hold)
    await page
      .getByTestId('btn-hold')
      .dispatchEvent('pointerup', { pointerId: 1, isPrimary: true, button: 0 })
      .catch(() => {})
    await sleep(570)
  }
}
export default bot
