import { botJoystick, roundOver, sleep, type Bot } from '../helpers'

// 依目前的手機視角往上推以向前跑，左右小幅換道躲開地形。
const bot: Bot = async (page, index) => {
  const stick = await botJoystick(page)
  const forward = 0.96 - (index % 4) * 0.035
  let phase = index * 1.8
  while (!(await roundOver(page))) {
    await stick.move(Math.sin(phase) * 0.37, -forward)
    phase += 0.52
    await sleep(220 + index * 28)
  }
  await stick.release()
}
export default bot
