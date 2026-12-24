import { roundOver, sleep, type Bot } from '../helpers'

const WORDS_BY_LEN: Record<number, string[]> = {
  2: [
    '蘋果', '香蕉', '珍珠', '奶茶', '薯條', '雞塊', '可樂', '玉米',
    '蛋糕', '餅乾', '西瓜', '橘子', '草莓', '葡萄', '起司', '拉麵',
    '壽司', '水餃', '便當', '麵包', '太陽', '月亮', '星星', '彩虹',
    '大海', '森林', '飛機', '火車', '公車', '腳踏', '電影', '音樂',
  ],
  3: [
    '巧克力', '冰淇淋', '棉花糖', '甜甜圈', '鳳梨酥', '鹽酥雞', '紅豆湯', '綠豆沙',
    '爆米花', '小籠包', '麻辣鍋', '蔥油餅', '太陽能', '遊樂園', '音樂會', '電影院',
    '圖書館', '博物館', '咖啡廳', '便利店', '長頸鹿', '無尾熊', '企鵝島', '蝴蝶結',
  ],
  4: [
    '快樂時光', '美好回憶', '天天開心', '派對之夜', '熱烈掌聲', '超級好吃', '大聲歡呼', '星空閃耀',
    '陽光普照', '清風徐來', '心想事成', '萬事如意', '夢想成真', '步步高升', '一帆風順', '勇氣十足',
    '驚喜連連', '滿載而歸', '笑口常開', '活力滿滿', '精彩絕倫', '熱情如火', '光芒萬丈', '奇思妙想',
  ],
  5: [
    '快樂的時光', '美麗的風景', '天空的星星', '今天的早餐', '甜甜的奶茶', '小小的秘密', '熱鬧的派對', '神奇的魔法',
    '清新的空氣', '夏天的西瓜', '滿地的雪花', '溫柔的海風', '動人的故事', '特別的禮物', '聰明的頭腦', '自然的風景',
  ],
}

// 注音挑戰 Bot：每題錯開約 1.8～3.0 秒點擊搶答按鈕（或打字送出對應字數中文詞），
// 口頭模式下由 0 號 Bot 於多名玩家搶答後代按大螢幕「答對加分」，呈現多輪真實搶答動態且不瞬間結算。
const bot: Bot = async (page, i, host) => {
  let lastRoundKey = ''
  let hostAwardedRound = ''
  let wordSeq = 0

  while (!(await roundOver(page))) {
    const panel = page.getByTestId('bp-phone-panel')
    const visible = await panel.isVisible().catch(() => false)
    if (!visible) {
      await sleep(220)
      continue
    }

    const phase = await panel.getAttribute('data-phase', { timeout: 500 }).catch(() => null)
    const round = await panel.getAttribute('data-round', { timeout: 500 }).catch(() => null)
    const mode = await panel.getAttribute('data-mode', { timeout: 500 }).catch(() => null)
    const lenAttr = await panel.getAttribute('data-letter-count', { timeout: 500 }).catch(() => null)
    const hasBuzzed = await panel.getAttribute('data-has-buzzed', { timeout: 500 }).catch(() => null)

    if (phase !== 'playing' || !round) {
      await sleep(220)
      continue
    }

    const roundKey = `${round}-${mode}`
    const roundNum = Number(round) || 1
    if (roundKey !== lastRoundKey) {
      lastRoundKey = roundKey
      // 錯開 1.8s ~ 3.0s，每題輪換領先玩家
      const orderOffset = (i + roundNum) % 4
      const delayMs = 1800 + orderOffset * 340 + ((i * 73 + roundNum * 41) % 180)
      await sleep(delayMs)
      if (await roundOver(page)) break
    }

    if (mode === '0') {
      if (hasBuzzed !== 'true') {
        const buzzBtn = page.getByTestId('bp-buzz-btn')
        if (await buzzBtn.isEnabled().catch(() => false)) {
          await buzzBtn.click({ timeout: 1000 }).catch(() => {})
        }
      }
      // 由 0 號 Bot 在多人已搶答後代房主點「答對加分」，讓 12s+ 錄影展現完整多輪搶答與加分
      if (i === 0 && host && hostAwardedRound !== roundKey) {
        await sleep(1200)
        if (await roundOver(page)) break
        const stage = host.getByTestId('bp-stage')
        const hostRound = await stage.getAttribute('data-round', { timeout: 500 }).catch(() => null)
        const hostPhase = await stage.getAttribute('data-phase', { timeout: 500 }).catch(() => null)
        const buzzCount = Number((await stage.getAttribute('data-buzz-count', { timeout: 500 }).catch(() => '0')) ?? '0')
        if (hostRound === round && hostPhase === 'playing' && buzzCount >= 1) {
          const correctBtn = host.getByTestId('bp-host-correct')
          if (await correctBtn.isEnabled().catch(() => false)) {
            await correctBtn.click({ timeout: 1000 }).catch(() => {})
            hostAwardedRound = roundKey
          }
        }
      }
    } else if (mode === '1') {
      const input = page.getByTestId('bp-text-input')
      const submit = page.getByTestId('bp-text-submit')
      if (await input.isVisible().catch(() => false)) {
        const len = Math.max(2, Math.min(5, Number(lenAttr) || 2))
        const pool = WORDS_BY_LEN[len] ?? WORDS_BY_LEN[2]
        const word = pool[((roundNum - 1) * 4 + i + wordSeq * 13) % pool.length]
        wordSeq += 1
        await input.fill(word, { timeout: 1000 }).catch(() => {})
        await submit.click({ timeout: 1000 }).catch(() => {})
      }
    }

    await sleep(300)
  }
}

export default bot
