import { expect, it } from 'vitest'
import words from './304-who-is-spy/words.json'
import trivia from './310-trivia-king/questions.json'
import duel from './313-qa-duel/questions.json'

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
  expect(triviaOf(261).question).not.toContain('Lobamba') // 行政首都是 Mbabane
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
