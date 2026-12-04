import { botJoystick, roundOver, sleep, tap, type Bot } from '../helpers'

type CrabState = {
  now: number
  solo: string
  crew: string[]
  crabX: number
  players: { id: string; x: number }[]
  pending: { x: number }[]
}

const bot: Bot = async (page, index, host) => {
  const stick = await botJoystick(page)
  const canvas = host.locator('canvas[data-render-engine="webgl"]').first()
  let lastSwing = -Infinity

  try {
    while (!(await roundOver(page))) {
      const raw = await canvas.getAttribute('data-preview-batch', { timeout: 500 }).catch(() => null)
      if (raw) {
        const state = JSON.parse(raw) as CrabState
        const player = state.players[index]
        const runner = state.players.find(candidate => candidate.id === state.solo)
        if (player && runner) {
          if (player.id === state.solo) {
            const threat = state.pending.find(hit => Math.abs(hit.x - player.x) < 2)
            const direction = threat ? (player.x > 0 ? -1 : 1) : Math.sin(state.now * 1.7)
            await stick.move(direction, 0)
          } else {
            const role = state.crew.indexOf(player.id)
            const chase = state.now >= 11.2
            const target = chase ? runner.x : runner.x * 0.35
            const steering = Math.max(-1, Math.min(1, (target - state.crabX) / 2))
            if (role === 0) await stick.move(steering, 0)

            if (role > 0 || state.crew.length <= 2) {
              const side = role === 0 ? Number(state.crew.length === 1 && steering > 0.25)
                : (role - 1 + Number(state.crew.length === 2)) % 2
              const impact = Math.max(-5.2, Math.min(5.2, state.crabX + (side ? 1.3 : -1.3)))
              // 展示移動和落點預警，讓攻方稍後才瞄準守方。
              if ((chase || Math.abs(impact - runner.x) > 4.3) && state.now - lastSwing >= 1.5) {
                await tap(page, 'btn-action').catch(() => {})
                lastSwing = state.now
              }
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
