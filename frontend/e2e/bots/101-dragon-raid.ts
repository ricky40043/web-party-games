import { botJoystick, roundOver, sleep, tap, type Bot } from '../helpers'

const WAY: Record<string, [number, number]> = { 上: [0, -1], 下: [0, 1], 左: [-1, 0], 右: [1, 0] }

/** 照手機提示玩：往弱點走、進範圍就攻擊、噴火時舉盾 */
const bot: Bot = async (page, i) => {
  const prompt = page.getByTestId('controller-prompt')
  let stick = await botJoystick(page)
  try {
    while (!(await roundOver(page))) {
      const text = (await prompt.textContent({ timeout: 500 }).catch(() => '')) ?? ''
      const way = WAY[text.match(/往([上下左右])靠近/)?.[1] ?? '']
      if (text.includes('防禦')) await tap(page, 'btn-secondary-action').catch(() => {})
      else if (way) {
        stick = await botJoystick(page).catch(() => stick)
        await stick.move(way[0] + (i % 2 ? 0.25 : -0.25), way[1])
      } else {
        await stick.release()
        await tap(page, 'btn-action').catch(() => {})
      }
      await sleep(260 + i * 15)
    }
  } finally {
    await stick.release()
  }
}
export default bot
