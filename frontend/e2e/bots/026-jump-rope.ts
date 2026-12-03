import { roundOver, sleep, tap, type Bot } from '../helpers'

const bot: Bot = async (page, player, host) => {
  const canvas = host.locator('canvas[data-render-engine="webgl"]').first()
  let lastBeat = -1
  while (!(await roundOver(page))) {
    const data = await canvas.getAttribute('data-preview-rope', { timeout: 1000 }).catch(() => null)
    if (!data) {
      await tap(page, 'btn-main').catch(() => {})
      await sleep(600 + player * 110)
      continue
    }
    const { index, phase } = JSON.parse(data) as { index: number; phase: number }
    if (index !== lastBeat && phase >= 0.90 + (player % 4) * 0.012) {
      await tap(page, 'btn-main').catch(() => {})
      lastBeat = index
    }
    await sleep(42)
  }
}
export default bot
