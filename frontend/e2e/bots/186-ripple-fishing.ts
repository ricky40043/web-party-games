import { botJoystick, roundOver, sleep, tap, type Bot } from '../helpers'

type Point = { x: number; z: number }
type FishingState = {
  now: number
  players: (Point & { finish: number | null })[]
  fish: (Point & { length: number; caught: boolean })[]
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)

const bot: Bot = async (page, index, host) => {
  const stick = await botJoystick(page)
  const canvas = host.locator('canvas[data-render-engine="webgl"]').first()
  const castAt = 6 + index * 1.7

  try {
    while (!(await roundOver(page))) {
      const raw = await canvas.getAttribute('data-preview-batch', { timeout: 500 }).catch(() => null)
      if (raw) {
        const state = JSON.parse(raw) as FishingState
        const player = state.players[index]
        if (player && !player.finish) {
          const target = state.fish.filter(fish => !fish.caught).sort((a, b) =>
            b.length - a.length || distance(a, player) - distance(b, player),
          )[0]
          if (target) {
            const ready = state.now >= castAt
            const angle = state.now * 1.8 + index * Math.PI / 2
            const goal = ready ? target : { x: target.x + Math.cos(angle) * 0.8, z: target.z + Math.sin(angle) * 0.8 }
            const magnitude = Math.max(0.45, distance(goal, player))
            await stick.move((goal.x - player.x) / magnitude, (goal.z - player.z) / magnitude)
            if (ready && distance(target, player) < 0.8) await tap(page, 'btn-action').catch(() => {})
          }
        } else await stick.release()
      }
      await sleep(115 + index * 7)
    }
  } finally {
    await stick.release()
  }
}

export default bot
