import { roundOver, sleep, type Bot } from '../helpers'

const SAMPLE_WORDS = [
  '蘋果', '香蕉', '珍珠奶茶', '薯條', '雞塊', '可樂', '玉米濃湯', '高麗菜',
  '貢丸', '金針菇', '魚板', '蝦餃', '聖誕樹', '麋鹿', '雪人', '禮物盒',
  '薑餅人', '圍巾', '手套', '熱可可', '台北車站', '西門站', '忠孝復興', '信義安和',
  '微積分', '體育課', '線性代數', '通識課', '太陽', '月亮', '太空船', '黑洞',
  '望遠鏡', '吉他', '拍立得', '行動電源', '耳機', '抱枕', '香氛蠟燭', '馬克杯',
]

// 定時炸彈 Bot：持彈時延遲 ~1.5～2.4 秒才交棒（或打字送出不重複答案），讓開局 12s+ 都在緊張傳炸彈
const bot: Bot = async (page, i) => {
  let seq = 0
  while (!(await roundOver(page))) {
    const panel = page.getByTestId('tb-turn-panel')
    const isHolder = await panel.getAttribute('data-is-holder', { timeout: 600 }).catch(() => null)
    if (isHolder === 'true') {
      const waitMs = 1500 + ((i * 211 + seq * 173) % 900)
      await sleep(waitMs)
      if (await roundOver(page)) break

      const stillHolder = await panel.getAttribute('data-is-holder', { timeout: 400 }).catch(() => null)
      if (stillHolder === 'true') {
        const passBtn = page.getByTestId('tb-pass-btn')
        const hasPassBtn = await passBtn.isVisible().catch(() => false)
        if (hasPassBtn) {
          await passBtn.click({ timeout: 1000 }).catch(() => {})
          seq += 1
        } else {
          const input = page.getByTestId('tb-text-input')
          const submit = page.getByTestId('tb-text-submit')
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
