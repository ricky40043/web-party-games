import { roundOver, sleep, tap, type Bot } from '../helpers'

// 光波對決：操作虛擬搖桿在圓形能量舞台走位瞄準，並定時按「光波」鍵（btn-action）發射能量波。
// 不同 index 採不同擺動頻率與發射節奏，讓各玩家自然產生擊退與擊落分差。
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
    // 持續變換角度在舞台內走位並朝不同方向瞄準
    angle += 0.9 + (i % 3) * 0.35 + (Math.random() - 0.5) * 0.8
    const strength = 0.45 + Math.random() * 0.45
    const r = (box.width / 2) * strength
    const x = cx + Math.cos(angle) * r
    const y = cy + Math.sin(angle) * r

    const type = step % 5 === 0 ? 'pointerdown' : 'pointermove'
    await pad.dispatchEvent(type, ev(x, y), opts).catch(() => {})

    // 定時按下「光波」發射能量波（冷卻 0.85 秒）
    if (step > 0 && step % (3 + (i % 2)) === 0) {
      await tap(page, 'btn-action').catch(() => {})
    }

    step++
    await sleep(250 + Math.random() * 150 + (i % 4) * 30)
  }

  if (box) {
    await pad.dispatchEvent('pointerup', ev(box.x + box.width / 2, box.y + box.height / 2), opts).catch(() => {})
  }
}

export default bot
