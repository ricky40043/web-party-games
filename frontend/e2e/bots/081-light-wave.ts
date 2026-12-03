import { botJoystick, roundOver, sleep, tap, type Bot } from '../helpers'

type Positions = { radius: number; players: ({ x: number; y: number; vx: number; vy: number } | null)[] }

const bot: Bot = async (page, index, host) => {
  const stick = await botJoystick(page)
  const canvas = host.locator('canvas[data-render-engine="webgl"]').first()
  const started = Date.now()
  let fired = 0
  while (!(await roundOver(page))) {
    const time = (Date.now() - started) / 1000
    const data = await canvas.getAttribute('data-preview-wave', { timeout: 1000 }).catch(() => null)
    const positions = data ? JSON.parse(data) as Positions : null
    const player = positions?.players[index]
    const angle = time * (index % 2 ? -1 : 1) + (index * Math.PI) / 2
    if (positions && player) {
      const radius = Math.min(150, positions.radius * 0.45)
      const dx = Math.cos(angle) * radius - player.x - player.vx * 0.21
      const dy = Math.sin(angle) * radius - player.y - player.vy * 0.21
      const length = Math.max(115, Math.hypot(dx, dy))
      await stick.move(dx / length, dy / length)
    } else if (!positions) {
      await stick.move(Math.cos(angle * 2.4) * 0.34, Math.sin(angle * 2.4) * 0.34)
    }
    if ((player || !positions) && time > 1.2 + index * 0.7 && time - fired > 2.7 + index * 0.15) {
      await tap(page, 'btn-action').catch(() => {})
      fired = time
    }
    await sleep(135)
  }
  await stick.release()
}

export default bot
