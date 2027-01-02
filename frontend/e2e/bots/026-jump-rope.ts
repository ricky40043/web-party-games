import { roundOver, sleep, tap, type Bot } from '../helpers'
import { AIR, START_INTERVAL, intervalAfter } from '../../src/games/026-jump-rope/logic'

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
    // 用「離拍點還有幾秒」決定起跳。八支手機同時跑時取樣較慢，只看最後 10% 相位會整拍漏掉。
    const interval = index === 0 ? START_INTERVAL : intervalAfter(index - 1)
    if (index !== lastBeat && (1 - phase) * interval <= AIR - 0.10 - (player % 4) * 0.03) {
      await tap(page, 'btn-main').catch(() => {})
      lastBeat = index
    }
    await sleep(42)
  }
}
export default bot
