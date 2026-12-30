import { roundOver, sleep, tap, type Bot } from '../helpers'

// 火球碰到人之前約 0.12～0.33 秒起跳才跳得過。看到火球接近就先算好時間，等到那一刻才跳；
// 目標抓 0.3 秒前，留一些給畫面與網路延遲。大火球可跳過的時機很窄，後段會有人失誤，名次才有差異。
const bot: Bot = async (page, i, host) => {
  await sleep(250)
  const canvas = host.locator('canvas[data-render-engine="webgl"]').first()
  const target = 0.29 + (i % 4) * 0.01
  let seen = -1
  while (!(await roundOver(page))) {
    const raw = await canvas.getAttribute('data-preview-batch', { timeout: 500 }).catch(() => null)
    const d = raw ? JSON.parse(raw) : null
    const p = d?.players[i]
    if (p && !p.out && d.now !== seen) {
      seen = d.now
      const contact = Math.min(...d.balls.map((q: { x: number; z: number; v: number; r: number }) => {
        const toward = (p.x - q.x) * Math.sign(q.v)
        return q.z === p.z && toward > 0 ? (toward - q.r - 0.25) / Math.abs(q.v) : Infinity
      }))
      if (contact < target + 0.2) {
        await sleep(Math.max(0, contact - target) * 1000)
        await tap(page, 'btn-action').catch(() => {})
        await sleep(500) // 還在空中
        continue
      }
    }
    await sleep(35 + i * 2)
  }
}
export default bot
