import { roundOver, sleep, type Bot } from '../helpers'

const SAMPLE_WORDS = [
  '台灣', '日本', '韓國', '法國', '義大利', '台北', '台中', '台南', '高雄', '花蓮',
  '珍珠奶茶', '鹽酥雞', '臭豆腐', '蚵仔煎', '大腸包小腸', '滷肉飯', '蛋餅', '蘿蔔糕',
  '蘋果', '芒果', '草莓', '西瓜', '聖誕樹', '麋鹿', '薑餅人', '雪人', '交換禮物',
  '平安夜', '聖誕襪', '熱可可', '圍巾', '手套', '羽絨衣', '公車', '高鐵', '捷運',
  '微積分', '統計學', '籃球', '羽球', '吉他', '鋼琴', '剪刀', '筆記本', '鉛筆盒',
]

// 詞語接龍 Bot：輪到自己時停頓 ~1.5～2.3 秒才按 wc-pass-btn（或打字送出不重複詞彙），確保開局 12s+ 持續活躍互動
const bot: Bot = async (page, i) => {
  let seq = 0
  while (!(await roundOver(page))) {
    const banner = page.getByTestId('wc-turn-banner')
    const isMyTurn = await banner.getAttribute('data-is-my-turn', { timeout: 600 }).catch(() => null)
    if (isMyTurn === 'true') {
      const waitMs = 1500 + ((i * 223 + seq * 167) % 800)
      await sleep(waitMs)
      if (await roundOver(page)) break

      const stillMyTurn = await banner.getAttribute('data-is-my-turn', { timeout: 400 }).catch(() => null)
      if (stillMyTurn === 'true') {
        const passBtn = page.getByTestId('wc-pass-btn')
        const hasPassBtn = await passBtn.isVisible().catch(() => false)
        if (hasPassBtn) {
          await passBtn.click({ timeout: 1000 }).catch(() => {})
          seq += 1
        } else {
          const input = page.getByTestId('wc-text-input')
          const submit = page.getByTestId('wc-text-submit')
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
    await sleep(250)
  }
}

export default bot
