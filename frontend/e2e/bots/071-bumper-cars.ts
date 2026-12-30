import { roundOver, sleep, tap, type Bot } from '../helpers'

// 碰碰車：操作虛擬搖桿在圓形舞台繞行對撞，並定時按「衝刺」鍵（btn-action）。
// 不同 index 採不同擺動頻率與衝刺節奏，讓各車自然產生高速撞擊與擊飛分差。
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
    // 每次重新量位置：說明或提示文字變長會把搖桿往下推，沿用舊座標會推錯方向
    box = await pad.boundingBox(opts).catch(() => null)
    if (!box) {
      await sleep(200)
      continue
    }
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2
    // 持續變換角度在舞台內切向與向心衝撞
    angle += 0.85 + (i % 3) * 0.35 + (Math.random() - 0.5) * 0.7
    const strength = 0.55 + Math.random() * 0.42
    const r = (box.width / 2) * strength
    const x = cx + Math.cos(angle) * r
    const y = cy + Math.sin(angle) * r

    const type = step % 5 === 0 ? 'pointerdown' : 'pointermove'
    await pad.dispatchEvent(type, ev(x, y), opts).catch(() => {})

    // 每隔幾步觸發一次「衝刺」爆發加速
    if (step > 1 && step % (4 + (i % 3)) === 0) {
      await tap(page, 'btn-action').catch(() => {})
    }

    step++
    await sleep(240 + Math.random() * 160 + (i % 5) * 25)
  }

  if (box) {
    await pad.dispatchEvent('pointerup', ev(box.x + box.width / 2, box.y + box.height / 2), opts).catch(() => {})
  }
}

export default bot
