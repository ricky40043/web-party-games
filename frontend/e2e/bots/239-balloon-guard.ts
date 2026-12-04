import { botJoystick, roundOver, sleep, tap, type Bot } from '../helpers'

type BalloonPlayer = { id: string; x: number; z: number }
type BalloonState = {
  now: number
  players: BalloonPlayer[]
  teamOf: Record<string, number>
  balloon: Record<string, boolean>
}

const distance = (a: BalloonPlayer, b: BalloonPlayer) => Math.hypot(a.x - b.x, a.z - b.z)

const bot: Bot = async (page, index, host) => {
  const stick = await botJoystick(page)
  const canvas = host.locator('canvas[data-render-engine="webgl"]').first()

  try {
    while (!(await roundOver(page))) {
      const raw = await canvas.getAttribute('data-preview-batch', { timeout: 500 }).catch(() => null)
      if (raw) {
        const state = JSON.parse(raw) as BalloonState
        const player = state.players[index]
        if (player) {
          const team = state.teamOf[player.id]
          const lead = state.players.find(candidate => state.teamOf[candidate.id] === team)
          const targets = state.players.filter(candidate => state.teamOf[candidate.id] !== team && state.balloon[candidate.id])
          targets.sort((a, b) => distance(a, player) - distance(b, player))
          const target = targets[0]
          if (target) {
            // 先示範護球和揮槌，留住各隊最後一顆氣球到雙方全面交戰。
            const attacking = state.now >= 11.2 || (lead?.id === player.id && targets.length > 1)
            const x = attacking ? target.x : Math.sin(state.now * 1.1 + index) * 4.2
            const z = attacking ? target.z : Math.cos(state.now * 1.1 + index) * 4.2
            const dx = x - player.x
            const dz = z - player.z
            const magnitude = Math.max(0.35, Math.hypot(dx, dz))
            await stick.move(dx / magnitude, dz / magnitude)
            if (attacking && distance(player, target) < 1.3) {
              await sleep(70)
              await tap(page, 'btn-action').catch(() => {})
            }
          }
        }
      }
      await sleep(115 + index * 7)
    }
  } finally {
    await stick.release()
  }
}

export default bot
