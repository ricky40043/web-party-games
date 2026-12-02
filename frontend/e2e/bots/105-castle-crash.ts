import { roundOver, sleep, tap, type Bot } from '../helpers'

// 魔王城突擊：三階段合作（破城門 → 奪鑰匙 → 踢炸彈打魔王）。
// 操作虛擬搖桿移動並定期點擊「動作」鍵（btn-action），不同 index 採不同走位偏移與節奏以產生個人貢獻分差。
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

    // 前幾步偏向往右側攻城槌區推進，之後全場循環走位閃避與找鑰匙/炸彈
    let x: number
    let y: number
    if (step < 6 + (i % 3)) {
      const r = (box.width / 2) * 0.78
      x = cx + r
      y = cy + (((i % 3) - 1) * r) / 3
    } else {
      angle += 0.75 + (i % 3) * 0.25 + (Math.random() - 0.5) * 0.6
      const strength = 0.55 + Math.random() * 0.35
      const r = (box.width / 2) * strength
      x = cx + Math.cos(angle) * r
      y = cy + Math.sin(angle) * r
    }

    const type = step % 5 === 0 ? 'pointerdown' : 'pointermove'
    await pad.dispatchEvent(type, ev(x, y), opts).catch(() => {})

    // 定時按「動作」鍵（階段 1 撞門、階段 2 衝刺、階段 3 踢炸彈）
    if (step % (2 + (i % 2)) === 0) {
      await tap(page, 'btn-action').catch(() => {})
    }

    step++
    await sleep(220 + Math.random() * 140 + (i % 4) * 25)
  }

  if (box) {
    await pad.dispatchEvent('pointerup', ev(box.x + box.width / 2, box.y + box.height / 2), opts).catch(() => {})
  }
}

export default bot
