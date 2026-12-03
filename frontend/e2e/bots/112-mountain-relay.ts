import { roundOver, sleep, type Bot } from '../helpers'

type Lane = { x: number; center: number; rockX?: number }

// 當棒者沿著畫面上的山路跑，碰到前方落石時向另一側閃避。
const bot: Bot = async (page, index, host) => {
  const stick = page.getByTestId('joystick')
  const opts = { timeout: 1000 }
  const box = await stick.boundingBox(opts)
  if (!box) throw new Error('找不到接力搖桿')
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  const pointer = { pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 }

  while (!(await roundOver(page))) {
    const data = await host.locator('canvas[data-render-engine="webgl"]').first()
      .getAttribute('data-preview-course', opts).catch(() => null)
    const lane = data ? (JSON.parse(data) as (Lane | null)[])[index] : null
    let offset = 0
    if (lane) {
      const avoid = lane.rockX === undefined ? 0 : lane.rockX >= lane.center ? -0.30 : 0.30
      offset = Math.max(-0.58, Math.min(0.58, (lane.center + avoid - lane.x) * 2.8))
    }
    if (!data || lane) {
      await stick.dispatchEvent('pointerdown', {
        ...pointer, clientX: center.x + offset * box.width / 2, clientY: center.y - box.height / 2,
      }, opts).catch(() => {})
    }
    await sleep(140 + index * 3)
  }
  await stick.dispatchEvent('pointerup', { ...pointer, clientX: center.x, clientY: center.y }, opts).catch(() => {})
}

export default bot
