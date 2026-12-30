import { roundOver, sleep, tap, botJoystick, type Bot } from '../helpers'

type Player = { id: string; x: number; z: number }

const bot: Bot = async (page, i, host) => {
  await sleep(250)
  const stick = await botJoystick(page)
  const canvas = host.locator('canvas[data-render-engine="webgl"]').first()
  try {
    while (!(await roundOver(page))) {
      const raw = await canvas.getAttribute('data-preview-batch', { timeout: 500 }).catch(() => null)
      if (raw) {
        const d = JSON.parse(raw)
        const p: Player = d.players[i]
        if (p) {
          const b = d.ball
          const side = d.teamOf[p.id]
          const team = d.players.filter((q: Player) => d.teamOf[q.id] === side) as Player[]
          const lane = team.indexOf(p)
          const home = ((lane + 0.5) / team.length - 0.5) * 6
          const forward = side === 0 ? -1 : 1
          // 分區接球，等球進入己方場地再追；回擊時往對面空角打。
          const receive = (b.toZ > 0 ? 0 : 1) === side && d.now >= d.serveAt &&
            b.end - d.now < 0.85 && Math.abs(home - b.toX) <= 3 / team.length + 1.2
          const dx = (receive ? b.toX : home) - p.x
          const dz = (receive ? b.toZ : -forward * 2.8) - p.z
          const scale = Math.max(0.4, Math.hypot(dx, dz))
          if (receive && b.end - d.now < 0.5 && Math.hypot(b.x - p.x, b.z - p.z) < 1.1) {
            await stick.move(p.x > 0 ? 0.8 : -0.8, forward * 0.6)
            await sleep(60)
            await tap(page, 'btn-action').catch(() => {})
          } else await stick.move(dx / scale, dz / scale)
        }
      }
      await sleep(115 + i * 7)
    }
  } finally { await stick.release() }
}
export default bot
