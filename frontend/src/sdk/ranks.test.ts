import { describe, expect, it } from 'vitest'
import { championLabel, championTitle, tiedRanks } from './ranks'

describe('同分名次', () => {
  it.each([
    ['兩人並列第一', [9, 9, 5, 1], [1, 1, 3, 4]],
    ['1、2、2、4', [9, 5, 5, 1], [1, 2, 2, 4]],
    ['全部同分', [0, 0, 0, 0], [1, 1, 1, 1]],
    ['沒有同分', [9, 7, 5, 1], [1, 2, 3, 4]],
    ['沒有人', [], []],
  ])('%s', (_, scores, ranks) => expect(tiedRanks(scores)).toEqual(ranks))

  it('標題：一位寫名字，放得下就列出並列者，放不下寫人數', () => {
    expect(championTitle(['小明'])).toBe('總冠軍：小明')
    expect(championTitle(['小明', '小華'])).toBe('並列總冠軍：小明、小華')
    expect(championTitle(['測試員1', '測試員2', '測試員3', '測試員4'])).toBe('4 人並列總冠軍')
    expect(championTitle(['名字很長的玩家一號', '名字很長的玩家二號'], 12)).toBe('2 人並列總冠軍')
  })

  it('單局結算卡', () => {
    expect(championLabel([{ rank: 1 }, { rank: 2 }], '最終冠軍')).toBe('最終冠軍')
    expect(championLabel([{ rank: 1 }, { rank: 1 }, { rank: 3 }], '最終冠軍')).toBe('🏆 2 人並列冠軍')
  })
})
