import { botJoystick, roundOver, sleep, tap, type Bot } from '../helpers'

type Spin = {
  players: ({ x: number; y: number; jumpCooldown: number } | null)[]
  arms: { angle: number; dir: number; speed: number }[]
}

const bot: Bot = async (page, index, host) => {
  const stick = await botJoystick(page)
  const canvas = host.locator('canvas[data-render-engine="webgl"]').first()
  const turn = Math.PI * 2
  let step = 0
  while (!(await roundOver(page))) {
    const data = await canvas.getAttribute('data-preview-arm', { timeout: 1000 }).catch(() => null)
    const arena = data ? JSON.parse(data) as Spin : null
    const player = arena?.players[index]
    if (arena && player) {
      const angle = Math.atan2(player.y, player.x)
      const arriving = arena.arms.some(arm => {
        const ahead = (((angle - arm.angle) * arm.dir % turn) + turn) % turn
        return ahead / arm.speed <= 0.36 + (index % 4) * 0.012
      })
      if (arriving && player.jumpCooldown <= 0) await tap(page, 'btn-action').catch(() => {})
    } else if (!arena) {
      await stick.move(Math.cos(step * 0.45 + index) * 0.6, Math.sin(step * 0.45 + index) * 0.6)
      if (step++ % 3 === 0) await tap(page, 'btn-action').catch(() => {})
    }
    await sleep(arena ? 45 : 300 + index * 50)
  }
  await stick.release()
}

export default bot
