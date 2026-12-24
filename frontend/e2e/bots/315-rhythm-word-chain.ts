import { roundOver, sleep, type Bot } from '../helpers'

const SAMPLE_WORDS = [
  '臭豆腐', '蚵仔煎', '珍奶', '芒果', '西瓜', '蘋果', '烏龍茶', '拿鐵',
  '柴犬', '貓咪', '企鵝', '日本', '韓國', '台灣', '台北', '台南',
  '捷運', '高鐵', '腳踏車', '茶葉蛋', '飯糰', '蛋餅', '蘿蔔糕', '貢丸',
  '金針菇', '拉麵', '壽司', '提拉米蘇', '布丁', '芒果冰', '工程師', '老師',
  '冰箱', '冷氣', '沙發', '鉛筆', '平底鍋', '襯衫', '球鞋', '紅色',
]

// 節奏接龍 Bot：輪到自己時延遲 ~1.4～1.9 秒踩拍點擊 rc-pass-btn（或打字送出不重複詞），確保 12s+ 持續流暢接龍
const bot: Bot = async (page, i) => {
  let seq = 0
  while (!(await roundOver(page))) {
    const banner = page.getByTestId('rc-turn-banner')
    const isMyTurn = await banner.getAttribute('data-is-my-turn', { timeout: 600 }).catch(() => null)
    if (isMyTurn === 'true') {
      const waitMs = 1400 + ((i * 173 + seq * 137) % 500)
      await sleep(waitMs)
      if (await roundOver(page)) break

      const stillMyTurn = await banner.getAttribute('data-is-my-turn', { timeout: 400 }).catch(() => null)
      if (stillMyTurn === 'true') {
        const passBtn = page.getByTestId('rc-pass-btn')
        const hasPassBtn = await passBtn.isVisible().catch(() => false)
        if (hasPassBtn) {
          await passBtn.click({ timeout: 1000 }).catch(() => {})
          seq += 1
        } else {
          const input = page.getByTestId('rc-text-input')
          const submit = page.getByTestId('rc-text-submit')
          const hasInput = await input.isVisible().catch(() => false)
          if (hasInput) {
            const base = SAMPLE_WORDS[(i * 7 + seq) % SAMPLE_WORDS.length]
            const word = `${base}${i + 1}${seq + 1}`
            await input.fill(word, { timeout: 1000 }).catch(() => {})
            await submit.click({ timeout: 1000 }).catch(() => {})
            seq += 1
          }
        }
      }
    }
    await sleep(200)
  }
}

export default bot
