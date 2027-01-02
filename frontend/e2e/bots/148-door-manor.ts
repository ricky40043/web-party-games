import { roundOver, sleep, tap, botJoystick, type Bot } from '../helpers'

type Runner = { floor: number; door: number; last: number | null; finishAt: number | null }

const bot: Bot = async (page, i, host) => {
  const canvas = host.locator('canvas[data-render-engine="webgl"]').first()
  const stick = await botJoystick(page)
  const tried = new Set<number>()
  let floor = -1
  let pending: { door: number; at: number; entering: boolean } | null = null
  try {
    while (!(await roundOver(page))) {
      await sleep(110 + i * 7)
      const raw = await canvas.getAttribute('data-preview-manor', { timeout: 500 }).catch(() => null)
      if (!raw) continue
      const { players, now } = JSON.parse(raw) as { players: Runner[]; now: number }
      const p = players[i]
      if (!p || p.finishAt !== null) continue
      if (p.floor !== floor) {
        floor = p.floor
        tried.clear()
        pending = null
      }
      // 同層傳送到別扇門才確認選錯，沒收到按鍵就留在原地重試。
      if (pending) {
        if (p.door !== pending.door) {
          if (pending.entering) tried.add(pending.door)
        } else if (now - pending.at < 1) continue
        pending = null
      }
      const elapsed = p.last === null ? Infinity : now - p.last
      if (tried.has(p.door)) {
        if (elapsed < 0.2) continue
        pending = { door: p.door, at: now, entering: false }
        const right = Array.from({ length: 5 - p.door }, (_, j) => p.door + 1 + j)
        await stick.move(right.some(door => !tried.has(door)) ? 1 : -1, 0)
        await sleep(50)
        await stick.release()
      } else if (elapsed >= 0.56) {
        pending = { door: p.door, at: now, entering: true }
        await tap(page, 'btn-action').catch(() => {})
      }
    }
  } finally {
    await stick.release()
  }
}
export default bot
