import { roundOver, sleep, tap, type Bot } from '../helpers'

// 巨蜂踩踏：按住搖桿每 300～600ms 換一個隨機方向，並每 0.5～1.5 秒按一次「跳」（btn-action）。
// 不同 index 的轉向與跳躍節奏不同，名次才會有差異。
const bot: Bot = async (page, i) => {
  const pad = page.getByTestId('joystick')
  const opts = { timeout: 1000 }
  const ev = (x: number, y: number) => ({ clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 })
  let box: { x: number; y: number; width: number; height: number } | null = null
  let down = false
  let nextJump = Date.now() + 500 + Math.random() * 1000
  while (!(await roundOver(page))) {
    // 每次重新量位置：說明或提示文字變長會把搖桿往下推，沿用舊座標會推錯方向
    box = await pad.boundingBox(opts).catch(() => null)
    if (!box) {
      await sleep(200)
      continue
    }
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2
    const a = Math.random() * Math.PI * 2
    const r = (box.width / 2) * (0.5 + Math.random() * 0.45)
    await pad.dispatchEvent(down ? 'pointermove' : 'pointerdown', ev(cx + Math.cos(a) * r, cy + Math.sin(a) * r), opts).catch(() => {})
    down = true
    if (Date.now() >= nextJump) {
      await tap(page, 'btn-action').catch(() => {})
      nextJump = Date.now() + 500 + Math.random() * 1000 + (i % 3) * 100
    }
    await sleep(300 + Math.random() * 300)
  }
  if (box) await pad.dispatchEvent('pointerup', ev(box.x + box.width / 2, box.y + box.height / 2), opts).catch(() => {})
}

export default bot
