import { roundOver, sleep, tap, botJoystick, type Bot } from '../helpers'

const bot: Bot = async (page, i, host) => {
  await sleep(250)
  const stick = await botJoystick(page)
  const canvas = host.locator('canvas[data-render-engine="webgl"]').first()
  let target = 1
  let previousSpeed = 0
  try {
    while (!(await roundOver(page))) {
      const raw = await canvas.getAttribute('data-preview-batch', { timeout: 500 }).catch(() => null)
      if (raw) {
        const d = JSON.parse(raw)
        const p = d.players[i]
        if (p) {
          const speed = d.vertical[p.id]
          // 落地或翅膀自動彈起才換目標，途中越過平台高度仍要對準同一階。
          if (d.grounded[p.id] || (previousSpeed < 0 && speed > 0)) {
            target = d.platforms.findIndex((q: { h: number }) => q.h > d.height[p.id] + 0.01)
          }
          previousSpeed = speed
          const platform = d.platforms[target]
          if (platform) await stick.move(Math.max(-1, Math.min(1, (platform.x - p.x) * 1.4)), 0)
          else await stick.release()
          if (d.grounded[p.id]) await tap(page, 'btn-action').catch(() => {})
        }
      }
      await sleep(115 + i * 7)
    }
  } finally { await stick.release() }
}
export default bot
