import { botJoystick, roundOver, sleep, tap, type Bot } from '../helpers'

type Skater = { x: number; y: number; vx: number; vy: number; dashCd: number }
type Ice = { radius: number; players: (Skater | null)[] }

const bot: Bot = async (page, index, host) => {
  const stick = await botJoystick(page)
  const canvas = host.locator('canvas[data-render-engine="webgl"]').first()
  const start = Date.now()

  while (!(await roundOver(page))) {
    const time = (Date.now() - start) / 1000
    const data = await canvas.getAttribute('data-preview-ice', { timeout: 1000 }).catch(() => null)
    const floor = data ? JSON.parse(data) as Ice : null
    const player = floor?.players[index]
    if (floor && player) {
      const safety = Math.min(190, floor.radius * 0.52)
      const angle = (index % 2 ? -1 : 1) * time * 1.1 + (index * Math.PI) / 2
      const nearest = floor.players.filter((opponent): opponent is Skater => !!opponent && opponent !== player)
        .map(opponent => ({ opponent, distance: Math.hypot(opponent.x - player.x, opponent.y - player.y) }))
        .sort((a, b) => a.distance - b.distance)[0]
      const canDash = nearest && time > 2 + index * 0.45 && player.dashCd <= 0 &&
        nearest.distance < 145 && nearest.distance > 75 &&
        Math.hypot(player.x, player.y) < safety && Math.hypot(nearest.opponent.x, nearest.opponent.y) < safety
      const goal = canDash ? nearest.opponent : { x: Math.cos(angle) * safety, y: Math.sin(angle) * safety }
      const dx = goal.x - player.x - player.vx * 0.20
      const dy = goal.y - player.y - player.vy * 0.20
      const length = Math.max(180, Math.hypot(dx, dy))
      await stick.move(dx / length, dy / length)
      if (canDash) {
        await sleep(48)
        await tap(page, 'btn-action').catch(() => {})
      }
    } else if (!floor) {
      const angle = (index * Math.PI) / 2 + time * 3
      await stick.move(Math.cos(angle) * 0.4, Math.sin(angle) * 0.4)
      if (time > 5 && Math.floor(time * 4) % (9 + index) === 0) await tap(page, 'btn-action').catch(() => {})
    }
    await sleep(floor ? 120 : 260)
  }
  await stick.release()
}

export default bot
