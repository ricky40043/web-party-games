import { roundOver, sleep, type Bot } from '../helpers'

// 虛擬搖桿（testId joystick）：每 260～480ms 隨機變換方向穿梭躲進安全缺口，直到回合結束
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
  while (!(await roundOver(page))) {
    // 每次重新量位置：說明或提示文字變長會把搖桿往下推，沿用舊座標會推錯方向
    box = await pad.boundingBox(opts).catch(() => null)
    if (!box) {
      await sleep(200)
      continue
    }
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2
    const angle = Math.random() * Math.PI * 2
    const radius = (box.width / 2) * (0.55 + Math.random() * 0.4)
    const x = cx + Math.cos(angle) * radius
    const y = cy + Math.sin(angle) * radius
    const type = step++ % 5 === 0 ? 'pointerdown' : 'pointermove'
    await pad.dispatchEvent(type, ev(x, y), opts).catch(() => {})
    await sleep(260 + Math.random() * 200 + (i % 8) * 15)
  }

  if (box) {
    await pad.dispatchEvent('pointerup', ev(box.x + box.width / 2, box.y + box.height / 2), opts).catch(() => {})
  }
}

export default bot
