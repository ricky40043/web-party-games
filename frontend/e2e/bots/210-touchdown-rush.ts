import { botJoystick, roundOver, sleep, tap, type Bot } from '../helpers'

type Point = { x: number; z: number }
type RushPlayer = Point & { id: string }
type RushState = { now: number; solo: string; boosts: number; players: RushPlayer[] }

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)

const bot: Bot = async (page, index, host) => {
  const stick = await botJoystick(page)
  const canvas = host.locator('canvas[data-render-engine="webgl"]').first()

  async function steer(from: Point, to: Point) {
    const length = Math.max(0.35, distance(from, to))
    await stick.move((to.x - from.x) / length, (to.z - from.z) / length)
  }

  try {
    while (!(await roundOver(page))) {
      const raw = await canvas.getAttribute('data-preview-batch', { timeout: 500 }).catch(() => null)
      if (raw) {
        const state = JSON.parse(raw) as RushState
        const player = state.players[index]
        const runner = state.players.find(candidate => candidate.id === state.solo)
        if (player && runner) {
          // 先示範持球橫移與防守站位，再進入衝刺和撲擒。
          const closing = state.now >= 11.2
          if (player.id === state.solo) {
            const defender = state.players.filter(candidate => candidate.id !== state.solo)
              .sort((a, b) => distance(a, player) - distance(b, player))[0]
            if (closing) {
              const dodge = defender && distance(defender, player) < 2.1
              await stick.move(dodge ? (player.x > defender.x ? 0.75 : -0.75) : 0, -1)
            } else {
              await steer(player, { x: Math.sin(state.now * 0.93) * 4.3, z: 2 + Math.cos(state.now * 0.82) })
            }
            if ((closing && state.boosts > 0) ||
                (!closing && state.boosts > 1 && defender && distance(defender, player) < 1.35)) {
              await tap(page, 'btn-action').catch(() => {})
            }
          } else {
            const target = closing ? runner : { x: runner.x + (index - 1.5), z: runner.z - 2.8 }
            await steer(player, target)
            if (closing && distance(runner, player) < 1.9) await tap(page, 'btn-action').catch(() => {})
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
