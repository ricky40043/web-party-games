import { botJoystick, roundOver, sleep, type Bot } from '../helpers'

type Point = { x: number; y: number }
type Positions = { players: (Point | null)[]; heaters: Point[] }

const bot: Bot = async (page, index, host) => {
  const stick = await botJoystick(page)
  const canvas = host.locator('canvas[data-render-engine="webgl"]').first()
  let step = 0
  while (!(await roundOver(page))) {
    const data = await canvas.getAttribute('data-preview-heaters', { timeout: 1000 }).catch(() => null)
    const positions = data ? JSON.parse(data) as Positions : null
    const player = positions?.players[index]
    if (positions && player) {
      const nearest = [...positions.heaters].sort((a, b) =>
        Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y))[0]
      const angle = index * Math.PI / 2
      const goal = nearest ?? { x: 960 + Math.cos(angle) * 100, y: 575 + Math.sin(angle) * 100 }
      const dx = goal.x + Math.cos(angle) * 34 - player.x
      const dy = goal.y + Math.sin(angle) * 34 - player.y
      const length = Math.max(75, Math.hypot(dx, dy))
      await stick.move(dx / length, dy / length)
    } else if (!positions) {
      await stick.move(Math.cos(step * 0.6 + index) * 0.66, Math.sin(step * 0.6 + index) * 0.66)
    }
    step++
    await sleep(positions ? 105 : 310)
  }
  await stick.release()
}

export default bot
