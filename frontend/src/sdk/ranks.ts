/** 名次顯示共用規則：和伺服器一致，同分同名次，下一名跳號（1、2、2、4）。只負責顯示，不影響計分。 */

/** `scores` 需已由第一名排到最後一名；分數相同的相鄰者名次相同。 */
export function tiedRanks(scores: readonly number[]): number[] {
  const out: number[] = []
  scores.forEach((s, i) => out.push(i > 0 && s === scores[i - 1] ? out[i - 1] : i + 1))
  return out
}

/** 結算卡只放得下一個人時的標題：第一名不只一位就寫明人數。 */
export function championLabel(rows: readonly { rank: number }[], single: string): string {
  const n = rows.filter((r) => r.rank === 1).length
  return n > 1 ? `🏆 ${n} 人並列冠軍` : single
}

/** 中文字算 2，英數算 1。 */
const textWidth = (s: string) => [...s].reduce((w, c) => w + (c.codePointAt(0)! > 0xff ? 2 : 1), 0)

/** 總頒獎標題：一位寫名字；並列時名字放得下就全部列出，放不下改寫人數。`room` 是名字可用的寬度。 */
export function championTitle(names: readonly string[], room = 30): string {
  if (names.length <= 1) return `總冠軍：${names[0] ?? ''}`
  const list = names.join('、')
  return textWidth(list) <= room ? `並列總冠軍：${list}` : `${names.length} 人並列總冠軍`
}
