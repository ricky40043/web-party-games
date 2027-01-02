import { roundOver, sleep, tap, botJoystick, type Bot } from '../helpers'

type Player = { id: string; x: number; z: number; out: boolean }

const bot: Bot = async (page, i, host) => {
  await sleep(250)
  const stick = await botJoystick(page)
  const canvas = host.locator('canvas[data-render-engine="webgl"]').first()
  try {
    while (!(await roundOver(page))) {
      const raw = await canvas.getAttribute('data-preview-batch', { timeout: 500 }).catch(() => null)
      if (raw) {
        const d = JSON.parse(raw)
        const players: Player[] = d.players
        const p = players[i]
        if (!p || p.out) {
          await stick.release()
        } else {
          const distance = (q: { x: number; z: number }) => Math.hypot(q.x - p.x, q.z - p.z)
          const nearest = players.filter(q => q.id !== p.id && !q.out)
            .sort((a, b) => distance(a) - distance(b))[0]
          const safe = Array.from({ length: 9 }, (_, k) => k).filter(k => !d.gone.includes(k))
            .map(k => ({ x: (k % 3 - 1) * 3, z: (Math.floor(k / 3) - 1) * 3 }))
            .sort((a, b) => distance(a) - distance(b))[0]
          // 趁平台完整時輪流追擊，之後以避開落穴為主。
          const chase = nearest && !d.gone.length && (i + Math.floor(d.now / 2)) % 2 === 0
          const target = chase ? nearest : safe
          const scale = Math.max(0.35, distance(target))
          await stick.move((target.x - p.x) / scale, (target.z - p.z) / scale)
          const elapsed = d.now - d.jump[p.id]
          const near = nearest && distance(nearest) < 1.6
          const jump = elapsed >= 0.85 && (near || distance(safe) > 2.1 || (chase && distance(nearest) < 2.6))
          const spin = near && elapsed >= 0.16 && elapsed < 0.85 && d.spin[p.id] < d.jump[p.id]
          if (jump || spin) await tap(page, 'btn-action').catch(() => {})
        }
      }
      await sleep(115 + i * 7)
    }
  } finally { await stick.release() }
}
export default bot
