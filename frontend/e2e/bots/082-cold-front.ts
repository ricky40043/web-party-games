import { roundOver, sleep, type Bot } from '../helpers'

// 寒流來襲：操作虛擬搖桿在雪原上移動與搶位，不同 index 採不同擺動頻率與方向。
const bot: Bot = async (page, i) => {
  const pad = page.getByTestId('joystick')
  const opts = { timeout: 1000 }
  const ev = (x: number, y: number) => ({
    clientX: x,
    clientY: y,
    pointerId: 1,
    pointerType: 'touch',
    isPrimary: true,
    button: 0,
  })
  let box: { x: number; y: number; width: number; height: number } | null = null
  let step = 0
  let angle = (i * Math.PI * 2) / 5

  while (!(await roundOver(page))) {
    if (!box) {
      box = await pad.boundingBox(opts).catch(() => null)
      if (!box) {
        await sleep(200)
        continue
      }
    }
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2
    angle += 0.8 + (i % 3) * 0.35 + (Math.random() - 0.5) * 0.9
    const strength = 0.5 + Math.random() * 0.45
    const r = (box.width / 2) * strength
    const x = cx + Math.cos(angle) * r
    const y = cy + Math.sin(angle) * r

    const type = step % 5 === 0 ? 'pointerdown' : 'pointermove'
    await pad.dispatchEvent(type, ev(x, y), opts).catch(() => {})

    step++
    await sleep(240 + Math.random() * 180 + (i % 6) * 20)
  }

  if (box) {
    await pad.dispatchEvent('pointerup', ev(box.x + box.width / 2, box.y + box.height / 2), opts).catch(() => {})
  }
}

export default bot
