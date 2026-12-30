import { describe, expect, it } from 'vitest'
import { layoutPodiumRow, layoutRankCard } from './stage'

// 中文字約等於字級寬，英數約 0.58
const measure = (t: string, size: number) => [...t].reduce((w, c) => w + (c.charCodeAt(0) > 255 ? 1 : 0.58), 0) * size
const stats = ['0 分', '100 (+100)', '0 分 (完美 0 下)', '0 層・最大連擊 0', '存活 58.3 秒', 'L1/3 24%', '🏁12.34 秒']

describe('名次卡排版', () => {
  it('不管成績多長、幾個人，名字至少完整 4 個字，而且不和成績重疊', () => {
    for (const n of [2, 4, 6, 8]) {
      const cardW = Math.min(280, (1920 - 96 - 14 * (n - 1)) / n), compact = cardW < 230
      for (const stat of stats) for (const name of ['小晴', '剛睡醒的貓', '跳舞的Squid']) {
        const c = layoutRankCard(measure, name, stat, cardW, compact)
        expect([...c.name].length).toBeGreaterThanOrEqual(Math.min(4, [...name].length))
        expect(name.startsWith(c.name)).toBe(true)
        const nameW = measure(c.name, c.nameSize), statW = measure(stat, c.statSize)
        if (c.twoLines) expect(58 + Math.max(nameW, statW)).toBeLessThanOrEqual(cardW - 11)
        else expect(58 + nameW + 8 + statW + 12).toBeLessThanOrEqual(cardW + 0.01)
        expect(c.statSize).toBeGreaterThanOrEqual(14)
      }
    }
  })
  it('放得下時維持原本的一行與字級', () => {
    expect(layoutRankCard(measure, '小晴', '0 分', 280, false)).toEqual({ name: '小晴', nameSize: 22, statSize: 21, twoLines: false })
  })
  it('8 人卡片下的系統長名字先縮字完整顯示，不被硬切', () => {
    const cardW = Math.min(280, (1920 - 96 - 14 * 7) / 8)
    for (const name of ['膨脹的安妮亞', '會發電的千駄ヶ谷', '偷偷摸摸的水獺', '香噴噴的Roller']) {
      for (const stat of ['0 分', '120 分', '存活 58.3 秒']) {
        const c = layoutRankCard(measure, name, stat, cardW, true)
        expect(c.name, `${name} / ${stat}`).toBe(name)
        expect(c.nameSize).toBeGreaterThanOrEqual(14)
        const nameW = measure(c.name, c.nameSize), statW = measure(stat, c.statSize)
        if (c.twoLines) expect(58 + Math.max(nameW, statW)).toBeLessThanOrEqual(cardW - 11)
        else expect(58 + nameW + 8 + statW + 12).toBeLessThanOrEqual(cardW + 0.01)
      }
    }
  })
  it('超長自訂名字降到最低字級仍放不下時才以「…」結尾，不硬切也不破 emoji', () => {
    const cardW = Math.min(280, (1920 - 96 - 14 * 7) / 8)
    for (const name of ['超級無敵宇宙霹靂海景大法師01', '這是一個超級無敵霹靂長的名字🎉']) {
      const c = layoutRankCard(measure, name, '0 分', cardW, true)
      expect(c.name.endsWith('…'), name).toBe(true)
      expect(c.nameSize).toBeGreaterThanOrEqual(14)
      expect(() => encodeURIComponent(c.name)).not.toThrow()
      const nameW = measure(c.name, c.nameSize), statW = measure('0 分', c.statSize)
      expect(58 + Math.max(nameW, statW)).toBeLessThanOrEqual(cardW - 11)
    }
  })
})

describe('頒獎台完整排名卡排版', () => {
  it('長名字與 026 長成績之間至少保留 16px 間距不黏字', () => {
    const innerW = 488 - 28
    const available = innerW - 66 - 8
    const longStats = ['跳 0 下・2.5 秒淘汰', '跳 5 下・8.3 秒淘汰', '存活 58.3 秒', '120 分']
    for (const stat of longStats) {
      for (const name of ['小晴', '星光閃耀的藍綠髮少年A', '超級無敵海景大法師02']) {
        const row = layoutPodiumRow(measure, name, stat, innerW)
        const nameW = measure(row.name, row.nameSize)
        const statW = measure(stat, row.statSize)
        expect(nameW + 16 + statW).toBeLessThanOrEqual(available + 0.01)
        expect(row.statSize).toBeGreaterThanOrEqual(16)
      }
    }
    const shortRow = layoutPodiumRow(measure, '小晴', '120 分', innerW)
    expect(shortRow).toEqual({ name: '小晴', nameSize: 22, statSize: 20 })
  })
})
