import { roundOver, sleep, type Bot } from '../helpers'

const bot: Bot = async (page, i) => {
  const pad = page.getByTestId('joystick')
  const opts = { timeout: 1000 }
  const ev = (x: number, y: number) => ({ clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 })
  let box: { x: number; y: number; width: number; height: number } | null = null
  let n = 0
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
    const a = (i * 0.9 + n * 0.65) % (Math.PI * 2)
    const r = (box.width / 2) * (0.65 + (i % 3) * 0.12)
    const x = cx + Math.cos(a) * r
    const y = cy + Math.sin(a) * r
    const type = n++ % 5 === 0 ? 'pointerdown' : 'pointermove'
    await pad.dispatchEvent(type, ev(x, y), opts).catch(() => {})
    await sleep(280 + (i % 6) * 45)
  }
  if (box) await pad.dispatchEvent('pointerup', ev(box.x + box.width / 2, box.y + box.height / 2), opts).catch(() => {})
}
export default bot
