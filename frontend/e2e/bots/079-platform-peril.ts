import { botJoystick, roundOver, sleep, tap, type Bot } from '../helpers'

type Platform = { id: number; x: number; y: number; w: number; h: number; state: string; stateTimer: number }
type Positions = {
  players: ({ x: number; y: number; vx: number; vy: number; standingPlatformId: number | null; jumpCooldown: number } | null)[]
  platforms: Platform[]
}

const bot: Bot = async (page, index, host) => {
  const stick = await botJoystick(page)
  const canvas = host.locator('canvas[data-render-engine="webgl"]').first()
  const started = Date.now()
  let targetId = 0
  let lastJump = 0
  while (!(await roundOver(page))) {
    const data = await canvas.getAttribute('data-preview-platforms', { timeout: 1000 }).catch(() => null)
    const positions = data ? JSON.parse(data) as Positions : null
    const player = positions?.players[index]
    const time = (Date.now() - started) / 1000
    if (positions && player) {
      const current = positions.platforms.find(platform => platform.id === player.standingPlatformId)
      const target = positions.platforms.find(platform => platform.id === targetId)
      const leave = current?.state === 'warning' && current.stateTimer < 1.1
      const nearest = positions.platforms.filter(platform => platform.state === 'solid' && platform.id !== current?.id)
        .sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y))[0]
      const goal = (leave ? nearest : current) ?? target
      if (goal) {
        targetId = goal.id
        const dx = goal.x + (index % 2 ? 48 : -48) - player.x - player.vx * 0.12
        const dy = goal.y + (index < 2 ? 43 : -43) - player.y - player.vy * 0.12
        const length = leave || !current ? Math.max(60, Math.hypot(dx, dy)) : Math.max(140, Math.hypot(dx, dy))
        await stick.move(dx / length, dy / length)
        if (current && player.jumpCooldown <= 0 && (leave || (time > 1.2 + index * 0.4 && time - lastJump > 2.1))) {
          await tap(page, 'btn-action').catch(() => {})
          lastJump = time
        }
      }
    } else if (!positions) {
      await stick.move(Math.cos(time * 2.5 + index) * 0.28, Math.sin(time * 2.5 + index) * 0.28)
      if (time - lastJump > 2.4) { await tap(page, 'btn-action').catch(() => {}); lastJump = time }
    }
    await sleep(90 + index * 6)
  }
  await stick.release()
}

export default bot
