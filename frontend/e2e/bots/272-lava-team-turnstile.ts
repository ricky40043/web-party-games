import { roundOver, sleep, tap, type Bot } from '../helpers'

// 站在自己的安全區。旋臂有兩端，使用下一次掃到腳下的角度，避免剛離開時誤跳。
const bot: Bot = async (page, i, host) => {
  const canvas = host.locator('canvas[data-render-engine="webgl"]').first()
  while (!(await roundOver(page))) {
    const raw = await canvas.getAttribute('data-preview-batch', { timeout: 500 }).catch(() => null)
    if (raw) {
      const { players, now, angle, jump } = JSON.parse(raw)
      const p = players[i]
      if (p && !p.out && now > 0 && now - jump[p.id] >= 0.82) {
        const remaining = ((Math.atan2(p.x, p.z) - angle) % Math.PI + Math.PI) % Math.PI
        const speed = (angle - 0.5) / (now * 0.72 + now * now * 0.025) * (0.72 + now * 0.05)
        if (remaining < speed * 0.49) await tap(page, 'btn-action').catch(() => {})
      }
    }
    await sleep(70 + i * 5)
  }
}
export default bot
