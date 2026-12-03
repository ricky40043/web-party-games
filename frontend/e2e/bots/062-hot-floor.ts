import { botJoystick, roundOver, sleep, type Bot } from '../helpers'

type Point = { x: number; y: number }
type Floor = { players: (Point | null)[]; safe: Point[] }

const bot: Bot = async (page, index, host) => {
  const stick = await botJoystick(page)
  const canvas = host.locator('canvas[data-render-engine="webgl"]').first()
  while (!(await roundOver(page))) {
    const data = await canvas.getAttribute('data-preview-floor', { timeout: 1000 }).catch(() => null)
    const board = data ? JSON.parse(data) as Floor : null
    const player = board?.players[index]
    if (board && player) {
      const nearest = [...board.safe].sort((a, b) =>
        Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y))[0]
      if (nearest) {
        const dx = nearest.x - player.x + (index % 2 ? 24 : -24)
        const dy = nearest.y - player.y + (index < 2 ? 24 : -24)
        const length = Math.max(65, Math.hypot(dx, dy))
        await stick.move(dx / length, dy / length)
      }
    } else if (!board) {
      const angle = Math.random() * Math.PI * 2
      await stick.move(Math.cos(angle) * 0.72, Math.sin(angle) * 0.72)
    }
    await sleep(board ? 95 : 310 + index * 17)
  }
  await stick.release()
}

export default bot
