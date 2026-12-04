import { roundOver, sleep, type Bot } from '../helpers'
import type { Page } from '@playwright/test'

export async function swipeMaze(page: Page, dx: number, dy: number) {
  const pad = page.getByTestId('maze-swipe-pad')
  const rect = await pad.boundingBox({ timeout: 1000 })
  if (!rect) throw new Error('找不到迷宮滑動面板')
  const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2
  const event = { pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 }
  await pad.dispatchEvent('pointerdown', { ...event, clientX: x, clientY: y }, { timeout: 1000 })
  await pad.dispatchEvent('pointermove', { ...event, clientX: x + dx, clientY: y + dy }, { timeout: 1000 })
  await pad.dispatchEvent('pointerup', { ...event, clientX: x + dx, clientY: y + dy }, { timeout: 1000 })
}

// 使用實際手機滑動介面，避免舊四鍵 testid 造成驗收與錄影無輸入。
const bot: Bot = async (page, i) => {
  const dirs = [[0, -60], [0, 60], [-60, 0], [60, 0]]
  const bias = Math.max(0, 0.5 - i * 0.07)
  while (!(await roundOver(page))) {
    const [dx, dy] = Math.random() < bias ? (Math.random() < 0.5 ? dirs[3] : dirs[1]) : dirs[Math.floor(Math.random() * dirs.length)]
    await swipeMaze(page, dx, dy).catch(() => {})
    await sleep(420 + Math.random() * 430)
  }
}
export default bot
