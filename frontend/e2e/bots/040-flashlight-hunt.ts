import { roundOver, sleep, type Bot } from '../helpers'

// 無頭瀏覽器沒有感測器，傾斜控制器會換成虛擬搖桿（testId joystick）。
// 按下後每 300～600ms 拖到隨機方向，直到回合結束再放開；不同 index 換方向的節奏不同，名次就會有差異。
const bot: Bot = async (page, i) => {
  const pad = page.getByTestId('joystick')
  const fallback = page.getByTestId('toggle-fallback')
  const opts = { timeout: 1000 }
  const ev = (x: number, y: number) => ({ clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 })
  let box: { x: number; y: number; width: number; height: number } | null = null
  let n = 0
  while (!(await roundOver(page))) {
    if (!box) {
      box = await pad.boundingBox(opts).catch(() => null)
      if (!box) {
        const label = await fallback.textContent(opts).catch(() => '')
        if (label?.includes('改用按鍵操作')) await fallback.click(opts).catch(() => {})
        await sleep(200)
        continue
      }
    }
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2
    const a = Math.random() * Math.PI * 2
    const r = (box.width / 2) * (0.5 + Math.random() * 0.5)
    const x = cx + Math.cos(a) * r
    const y = cy + Math.sin(a) * r
    // 每幾次重按一次，避免開局時被鎖住而沒按到
    const type = n++ % 5 === 0 ? 'pointerdown' : 'pointermove'
    await pad.dispatchEvent(type, ev(x, y), opts).catch(() => {})
    await sleep(300 + Math.random() * 200 + (i % 8) * 12)
  }
  if (box) await pad.dispatchEvent('pointerup', ev(box.x + box.width / 2, box.y + box.height / 2), opts).catch(() => {})
}
export default bot
