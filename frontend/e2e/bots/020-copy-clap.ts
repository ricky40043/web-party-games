import { roundOver, sleep, tap, type Bot } from '../helpers'

// 看到「換你」才拍；每支手機拍的下數與間隔不同，名次就會有差
const bot: Bot = async (page, i) => {
  let handled = ''
  while (!(await roundOver(page))) {
    const prompt = (await page.getByTestId('controller-prompt').textContent({ timeout: 500 }).catch(() => '')) ?? ''
    if (prompt.includes('換你') && prompt !== handled) {
      handled = prompt
      const n = 3 + (i % 4)
      for (let k = 0; k < n; k++) {
        await tap(page, `lane-${Math.random() < 0.5 ? 0 : 1}`).catch(() => {})
        await sleep(300 + i * 40 + Math.random() * 150)
      }
    }
    await sleep(150)
  }
}
export default bot
