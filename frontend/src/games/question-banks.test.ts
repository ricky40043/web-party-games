import { expect, it } from 'vitest'
import words from './304-who-is-spy/words.json'
import trivia from './310-trivia-king/questions.json'
import duel from './313-qa-duel/questions.json'
import names from './zh-names.json'

// 審查時確認過的題庫錯誤，避免改回去。
const triviaOf = (id: number) => trivia.find(q => q.id === id)!
const triviaAnswer = (id: number) => triviaOf(id).options[triviaOf(id).correct]
const duelOf = (id: number) => duel.find(q => q.id === id)!

it('304 兩個詞不是同一個東西的不同寫法', () => {
  // 玩家只看得到詞彙；同物異名會讓臥底和平民拿到一樣的線索
  const same = [['魯味', '滷味'], ['卤味', '滷味'], ['宵夜', '消夜'], ['豬血糕', '米血']]
  const key = (a: string, b: string) => [a, b].sort().join('/')
  const pairs = words.map(w => key(w.wordA, w.wordB))
  for (const [a, b] of same) expect(pairs).not.toContain(key(a, b))
  expect(JSON.stringify(words)).not.toMatch(/卤|魯味/)
  expect(new Set(pairs).size).toBe(words.length)
})

it('310 題目沒有第二個正確選項', () => {
  expect(triviaOf(137).options).not.toContain('平滑肌') // 立毛肌就是平滑肌
  expect(triviaOf(77).options).not.toContain('無線電波') // 無線電波同樣逃不出黑洞
  expect(triviaOf(35).question).toContain('不四捨五入') // 3.141 與 3.142
  expect(triviaOf(261).question).toContain('墨巴本') // 行政首都，不是立法首都洛班巴
  expect(triviaOf(20).question).not.toContain('唯一') // 河馬、犀牛等也不會跳
})

it('310 沒有錯字與夾雜的英文', () => {
  expect(JSON.stringify(trivia)).not.toMatch(/無考拉|在在|強強|delayed/)
  expect(triviaAnswer(5)).toBe('蝙蝠')
  expect(triviaOf(5).question).not.toContain('唯一不會飛')
})

it('313 題目沒有第二個正確選項', () => {
  expect(duelOf(320).options).not.toContain('共價鍵') // 肽鍵就是共價鍵
  expect(duelOf(285).options).not.toContain('波長') // 音速固定時波長與頻率一一對應
  expect(duelOf(449).options).not.toContain('菲律賓') // 菲律賓也稱千島之國
  expect(duelOf(354).question).toContain('江戶幕府') // 統一戰國的通說是豐臣秀吉
  expect(duelOf(475).options).not.toContain('檀香山港') // 珍珠港就在檀香山旁
  expect(duelOf(576).options).not.toContain('英國') // 參賽的是英格蘭
})

it('313 答案符合史實與現況', () => {
  expect(duelOf(371).correct).toBe('希臘') // 故都佩拉在今希臘境內
  expect(duelOf(440).correct).toBe('近地軌道') // 2026 年改為近地軌道對接測試
  expect(duelOf(579).correct).toBe('澳洲') // 2026/3 McEvoy 20.88
  expect(duelOf(525).correct).toBe('障礙與跑步') // 巴黎奧運後障礙取代馬術
  expect(duelOf(601).question).toContain('哪一座城市')
  for (const q of duel) expect(q.options, String(q.id)).toContain(q.correct)
})

const countries: Record<string, string> = names.countries
const capitals: Record<string, string> = names.capitals
const elements: Record<string, string> = names.elements
const texts = (q: { question: string; options: string[] }) => [q.question, ...q.options]

it('譯名對照表沒有兩個名稱譯成同一個詞', () => {
  for (const table of [countries, capitals, elements]) expect(new Set(Object.values(table)).size).toBe(Object.keys(table).length)
  expect(Object.keys(elements)).toHaveLength(118)
})

it('310 沒有殘留英文名稱，只留元素符號與通用縮寫', () => {
  const allowed = new Set([...Object.keys(elements), 'DNA', 'NASA', 'K', 'CO', 'Pi', 'pH', 'atm', 'm', 's'])
  for (const q of trivia) for (const t of [...texts(q), q.explanation])
    for (const w of t.match(/[A-Za-zÀ-ÖØ-öø-ž]+/g) ?? []) expect(allowed.has(w), `${q.id}：${t}`).toBe(true)
})

it('310 國名、首都、元素都照對照表，答案正確且選項不重複', () => {
  const countryNames = new Set(Object.values(countries))
  const capitalNames = new Set(Object.values(capitals))
  const symbolOf = Object.fromEntries(Object.entries(elements).map(([s, n]) => [n, s]))
  let checked = 0
  for (const q of trivia) {
    expect(new Set(q.options).size, String(q.id)).toBe(4)
    const answer = q.options[q.correct]
    let m
    if ((m = q.question.match(/^「(.+)」是哪一個國家的首都？$/))) {
      expect(capitalNames.has(m[1]), m[1]).toBe(true)
      for (const o of q.options) expect(countryNames.has(o), o).toBe(true)
      expect(q.explanation).toBe(`${m[1]}是${answer}的首都。`)
    } else if ((m = q.question.match(/^從地理分區來看，(.+)位於哪一洲？$/))) {
      expect(countryNames.has(m[1]), m[1]).toBe(true)
      expect(q.explanation).toBe(`${m[1]}位於${answer}。`)
    } else if ((m = q.question.match(/^化學元素「(.+)」的元素符號是什麼？$/))) expect(answer).toBe(symbolOf[m[1]])
    else if ((m = q.question.match(/^化學元素「(.+)」的原子序是多少？$/))) expect(q.explanation).toBe(`${m[1]}的原子序是 ${answer}，元素符號為 ${symbolOf[m[1]]}。`)
    else if ((m = q.question.match(/^元素符號「(.+)」代表哪一種化學元素？$/))) expect(answer).toBe(elements[m[1]])
    else continue
    checked++
  }
  expect(checked).toBe(716)
  expect(new Set(trivia.map(q => q.question)).size).toBe(trivia.length)
})

it('310 翻譯沒有更動任何答案索引', () => {
  let h = 0
  for (const q of trivia) h = (Math.imul(h, 31) + q.correct + 1) | 0
  expect(h).toBe(767775420)
})

it('310、313 首都題避開有爭議或已過時的說法', () => {
  for (const id of [191, 475]) expect(triviaOf(id).question).not.toContain('首都')
  expect(triviaOf(255).question).toContain('和平城') // 赤道幾內亞 2026/1 遷都
  for (const id of [57, 137]) expect(duelOf(id).question).not.toContain('首都') // 可倫坡
})

it('313 與 310 用同一套台灣慣用譯名', () => {
  const foreign = /悉尼|阿塞拜|伯利茲|特立尼達|薩拉熱窩|薩格勒布|第比利斯|珠穆朗瑪|北冰洋|里海|瑪雅|奧斯曼|伊麗莎白|絲綢|線粒體|毛細血管|細胞器|升華|衍射|莫氏震度|國際象棋|弗拉門戈|比薩餅|大米|博爾特|科比|勒布朗/
  for (const q of [...trivia, ...duel]) for (const t of texts(q)) expect(t, String(q.id)).not.toMatch(foreign)
  const capitalNames = new Set(Object.values(capitals))
  const countryNames = new Set(Object.values(countries))
  for (const q of duel) {
    const m = q.question.match(/^哪一個城市是(.+)的首都？$/)
    if (!m) continue
    expect(countryNames.has(m[1]), m[1]).toBe(true)
    expect(capitalNames.has(q.correct), q.correct).toBe(true)
  }
})

it('313 會過時或無法確認的時事題已換掉', () => {
  expect(duelOf(445).question).not.toContain('LINK') // 任務未完成軌道提升
  expect(duelOf(444).question).not.toContain('堪薩斯城')
  expect(duel.map(texts).flat().join()).not.toMatch(/近期新聞/)
})

it('題庫沒有手機可能顯示成方框的罕用字', () => {
  // 只收 Unicode 最早的漢字區（U+4E00～U+9FA5），手機內建字型都有；
  // 𨧀（105）、䥑（109）、鿫（118）等元素在後來的擴充區，舊手機會變成方框
  const rare = /(?![\u4e00-\u9fa5])[\p{Script=Han}\p{Co}]/u
  for (const c of ['𨧀', '𨭎', '𨨏', '𨭆', '䥑', '鿬', '鿫']) expect(rare.test(c), c).toBe(true)
  for (const c of ['鉨', '鏌', '鈾']) expect(rare.test(c), c).toBe(false)
  for (const bank of [trivia, duel]) for (const q of bank) {
    const t = JSON.stringify(q)
    expect(rare.test(t), t).toBe(false)
  }
  for (const w of words) expect(rare.test(w.wordA + w.wordB + w.category), String(w.id)).toBe(false)
})
