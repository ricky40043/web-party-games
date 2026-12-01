import { roundOver, sleep, tap, type Bot } from '../helpers'

// 讀手機提示：出現「拉竿！」就在 (150 + i×70) ms 後按，0 號反應最快。
// 3、7 號偶爾在等待時偷按，用來走過「太早了」的流程。
const bot: Bot = async (page, i) => {
  const delay = 150 + i * 70
  let lastPrompt = ''
  let acted = false
  while (!(await roundOver(page))) {
    const prompt =
      (await page
        .getByTestId('controller-prompt')
        .textContent({ timeout: 200 })
        .catch(() => '')) ?? ''
    if (prompt !== lastPrompt) {
      lastPrompt = prompt
      acted = false
    }
    if (!acted && prompt.includes('拉竿！')) {
      acted = true
      await sleep(delay)
      await tap(page, 'btn-main').catch(() => {})
    } else if (!acted && i % 4 === 3 && prompt.includes('盯著浮標')) {
      acted = true
      if (Math.random() < 0.4) {
        await sleep(500)
        await tap(page, 'btn-main').catch(() => {})
      }
    }
    await sleep(40)
  }
}
export default bot
