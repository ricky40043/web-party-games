import type { Page } from '@playwright/test'
import { roundOver, sleep, tap, type Bot } from '../helpers'

async function stick(page: Page, type: 'pointerdown' | 'pointermove' | 'pointerup', dx: number, dy: number): Promise<boolean> {
  const joy = page.getByTestId('joystick')
  const box = await joy.boundingBox({ timeout: 1000 }).catch(() => null)
  if (!box) return false
  const clientX = box.x + box.width / 2 + (dx * box.width) / 2
  const clientY = box.y + box.height / 2 + (dy * box.height) / 2
  return joy
    .dispatchEvent(type, { clientX, clientY, pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 }, { timeout: 1000 })
    .then(() => true)
    .catch(() => false)
}

// 救援大作戰：交替往外圍搜尋與回中央高地，並定期按「搬運」（btn-action）撿起物品
const bot: Bot = async (page, i) => {
  let down = false
  let phase = 0
  const actionRate = 0.45 + (i % 4) * 0.12
  while (!(await roundOver(page))) {
    if (!down) down = await stick(page, 'pointerdown', 0, 0)
    if (down) {
      // 交替朝不同方向移動，增加經過物品與高地撤離點的機率
      const angle = (phase * 1.1 + i * 0.9 + (Math.random() - 0.5) * 0.8) % (Math.PI * 2)
      if (!(await stick(page, 'pointermove', Math.cos(angle) * 0.85, Math.sin(angle) * 0.85))) down = false
      phase += 1
    }
    if (Math.random() < actionRate && (await page.getByTestId('btn-action').count().catch(() => 0)) > 0) {
      await tap(page, 'btn-action').catch(() => {})
    }
    await sleep(320 + Math.random() * 280)
  }
  if (down) await stick(page, 'pointerup', 0, 0)
}

export default bot
