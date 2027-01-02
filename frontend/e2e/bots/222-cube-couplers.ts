import { roundOver, sleep, tap, botJoystick, type Bot } from '../helpers'

const direction = (target: number, current: number) => {
  const diff = (target - current + 4) % 4
  return diff === 0 ? 0 : diff <= 2 ? 1 : -1
}

const bot: Bot = async (page, i, host) => {
  await sleep(250)
  const stick = await botJoystick(page)
  const canvas = host.locator('canvas[data-render-engine="webgl"]').first()
  try {
    while (!(await roundOver(page))) {
      const raw = await canvas.getAttribute('data-preview-batch', { timeout: 500 }).catch(() => null)
      if (raw) {
        const d = JSON.parse(raw)
        const p = d.players[i]
        if (p) {
          const s = d.puzzles[d.teamOf[p.id]]
          const left = d.half[p.id] === 0
          // 兩半各自對準固定角度，讓 b - a 等於目標，避免互追而錯過穩定時間。
          const solo = !d.players.some((other: { id: string }) =>
            other.id !== p.id && d.teamOf[other.id] === d.teamOf[p.id])
          const current = left ? s.a : s.b
          const x = direction(left ? 1 : 1 + s.target[0], current[0])
          const z = direction(left ? 1 : 1 + s.target[1], current[1])
          if (d.now < s.at || (!x && !z)) await stick.release()
          else await stick.move(x, x ? 0 : z)
          const other = left ? s.b : s.a
          const needsTurn = other.some((angle: number, axis: number) =>
            angle !== (left ? (1 + s.target[axis]) % 4 : 1))
          if (solo && d.now >= s.at && !x && !z && needsTurn) {
            await tap(page, 'btn-action').catch(() => {})
          }
        }
      }
      await sleep(115 + i * 7)
    }
  } finally { await stick.release() }
}
export default bot
