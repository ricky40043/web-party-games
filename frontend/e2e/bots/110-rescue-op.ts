import { roundOver, sleep, tap, type Bot } from '../helpers'

type Point = { x: number; y: number }
type Rescue = {
  players: Array<Point & { carrying: 'animal' | 'supply' | null }>
  items: Array<Point & { id: number }>
}

const destinations = { animal: { x: 760, y: 440 }, supply: { x: 1160, y: 440 } }

const bot: Bot = async (page, index, host) => {
  const stick = page.getByTestId('joystick')
  const opts = { timeout: 1000 }
  const box = await stick.boundingBox(opts)
  if (!box) throw new Error('找不到救援搖桿')
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  const pointer = { pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 }
  let direction = index * Math.PI / 2
  let targetId: number | undefined

  while (!(await roundOver(page))) {
    const data = await host.locator('canvas[data-render-engine="webgl"]').first()
      .getAttribute('data-preview-rescue', opts).catch(() => null)
    const scene = data ? JSON.parse(data) as Rescue : null
    const player = scene?.players[index]
    let x = Math.cos(direction)
    let y = Math.sin(direction)
    let shouldAct = !scene
    if (scene && player) {
      const items = [...scene.items].sort((a, b) => a.y - b.y)
      const item = items.find(item => item.id === targetId) ?? items[index % items.length]
      targetId = player.carrying ? undefined : item?.id
      const goal = player.carrying ? destinations[player.carrying] : item
      if (goal) {
        const dx = goal.x - player.x
        const dy = goal.y - player.y
        const distance = Math.hypot(dx, dy)
        x = dx / Math.max(distance, 60)
        y = dy / Math.max(distance, 60)
        shouldAct = !player.carrying && distance < 65
      }
    }
    await stick.dispatchEvent('pointerdown', {
      ...pointer, clientX: center.x + x * box.width / 2, clientY: center.y + y * box.height / 2,
    }, opts).catch(() => {})
    if (shouldAct) await tap(page, 'btn-action').catch(() => {})
    await sleep(240 + index * 20)
    direction += 0.7
  }
  await stick.dispatchEvent('pointerup', { ...pointer, clientX: center.x, clientY: center.y }, opts).catch(() => {})
}

export default bot
