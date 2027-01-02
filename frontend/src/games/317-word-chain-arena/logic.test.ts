import { describe, expect, it } from 'vitest'
import view from './index.ts?raw'
import type { RosterPlayer } from '@/sdk/types'
import { seededRandom } from '@/sdk/random'
import {
  getCategoryBank,
  normalizeWord,
  PASS_SCORE,
  WordChainEngine,
} from './logic'

function makePlayers(count: number): RosterPlayer[] {
  const palette = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316']
  const emojis = ['🐻', '🦊', '🐰', '🐼', '🐸', '🐯', '🐶', '🐱']
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `玩家${i + 1}`,
    avatar: '',
    color: `c${i + 1}`,
    hex: palette[i % palette.length],
    character: 'bear',
    emoji: emojis[i % emojis.length],
  }))
}

function fixedRng(values: number[]): () => number {
  let idx = 0
  return () => values[idx++ % values.length]
}

describe('317-word-chain-arena WordChainEngine', () => {
  it('一般與聖誕雙主題分類題庫皆豐富且不重複', () => {
    const bank = getCategoryBank()
    expect(bank.general.length).toBeGreaterThanOrEqual(22)
    expect(bank.christmas.length).toBeGreaterThanOrEqual(10)
    expect(new Set(bank.general.map((c) => c.id)).size).toBe(bank.general.length)
    expect(new Set(bank.general.map((c) => c.title)).size).toBe(bank.general.length)
    expect(new Set(bank.christmas.map((c) => c.id)).size).toBe(bank.christmas.length)
    expect(new Set(bank.christmas.map((c) => c.title)).size).toBe(bank.christmas.length)
  })

  it('theme 選項正確篩選一般分類、聖誕快手與混合主題', () => {
    const bank = getCategoryBank()
    const generalIds = new Set(bank.general.map((c) => c.id))
    const xmasIds = new Set(bank.christmas.map((c) => c.id))
    const players = makePlayers(3)

    const g = new WordChainEngine(players, { theme: 0, rounds: 3, first: 0 }, fixedRng([0.1, 0.3, 0.7]))
    expect(generalIds.has(g.category.id)).toBe(true)

    const x = new WordChainEngine(players, { theme: 1, rounds: 3, first: 0 }, fixedRng([0.2, 0.4, 0.6]))
    expect(xmasIds.has(x.category.id)).toBe(true)

    const m = new WordChainEngine(players, { theme: 2, rounds: 3, first: 0 }, fixedRng([0.9, 0.5, 0.2]))
    expect(generalIds.has(m.category.id) || xmasIds.has(m.category.id)).toBe(true)
  })

  it('1 人單機主持模式：倒數歸零不卡死不結束，四顆主持按鈕皆順暢運作', () => {
    const solo = makePlayers(1)
    const engine = new WordChainEngine(solo, { inputMode: 0, theme: 2, turnSeconds: 8, rounds: 2, first: 0 }, fixedRng([0.1, 0.5, 0.8]))
    expect(engine.isSoloHost).toBe(true)
    expect(engine.phase).toBe('playing')
    expect(engine.remainingSec).toBe(8)

    // 倒數自然歸零：停在 timerExpired，不會自動失誤或結束遊戲
    expect(engine.tick(9)).toBe('timeout-hold')
    expect(engine.phase).toBe('playing')
    expect(engine.timerExpired).toBe(true)
    expect(engine.remainingSec).toBe(0)
    expect(engine.getPlayerStats('p1').misses).toBe(0)

    // 主持人再推時間仍穩定等待裁決
    expect(engine.tick(10)).toBe('none')
    expect(engine.phase).toBe('playing')

    // 主持人按「接詞成功・下一位」：+20 分、累計接詞、連勝 +1、重置倒數、解除逾時警示
    expect(engine.hostPass().ok).toBe(true)
    expect(engine.timerExpired).toBe(false)
    expect(engine.remainingSec).toBe(8)
    expect(engine.getPlayerStats('p1').score).toBe(PASS_SCORE)
    expect(engine.getPlayerStats('p1').passes).toBe(1)
    expect(engine.streak).toBe(1)
    expect(engine.roundWords).toHaveLength(1)

    // 主持人按「換主題」：換新分類且清空本輪詞彙牆
    const prevTopicId = engine.category.id
    expect(engine.hostSkipTopic().ok).toBe(true)
    expect(engine.category.id).not.toBe(prevTopicId)
    expect(engine.roundWords).toHaveLength(0)
    expect(engine.remainingSec).toBe(8)

    // 主持人按「逾時記失誤」：記 1 失誤、連勝歸零、進第 2 輪
    const r1 = engine.hostMiss('miss')
    expect(r1.ok).toBe(true)
    expect(r1.finished).toBe(false)
    expect(engine.round).toBe(2)
    expect(engine.streak).toBe(0)
    expect(engine.getPlayerStats('p1').misses).toBe(1)

    // 主持人主動結算
    engine.forceFinish()
    expect(engine.phase).toBe('finished')
    const result = engine.getResult()
    expect(result.scores.p1).toBe(PASS_SCORE)
    expect(result.details?.p1).toContain('主題')
  })

  it('0 人防呆也不會崩潰，自動建立虛擬主持席', () => {
    const engine = new WordChainEngine([], { turnSeconds: 12, rounds: 3, first: 0 }, fixedRng([0.3]))
    expect(engine.isSoloHost).toBe(true)
    expect(engine.hostPass('鹽酥雞').ok).toBe(true)
    expect(engine.getResult().scores['solo-host']).toBe(PASS_SCORE)
  })

  it('多人連線口頭模式：僅輪到自己能接棒，接詞成功 +20 分並輪轉重置倒數', () => {
    const players = makePlayers(4)
    const engine = new WordChainEngine(players, { inputMode: 0, theme: 0, turnSeconds: 12, rounds: 3, first: 0 }, fixedRng([0.2, 0.4, 0.6]))
    expect(engine.isSoloHost).toBe(false)
    expect(engine.currentPlayerId).toBe('p1')

    // 非當回合不可送出
    expect(engine.submitPass('p2').ok).toBe(false)
    // 口頭模式不可走打字通道
    expect(engine.submitWord('p1', '台北').ok).toBe(false)

    // 時間經過 5 秒後 p1 成功接詞 -> +20、輪到 p2、重置倒數回 12
    engine.tick(5)
    expect(engine.remainingSec).toBe(7)
    expect(engine.submitPass('p1').ok).toBe(true)
    expect(engine.currentPlayerId).toBe('p2')
    expect(engine.remainingSec).toBe(12)
    expect(engine.getPlayerStats('p1').score).toBe(PASS_SCORE)
    expect(engine.streak).toBe(1)

    // 確認手機視圖 isMyTurn 狀態正確
    expect(engine.playerView('p2').isMyTurn).toBe(true)
    expect(engine.playerView('p1').isMyTurn).toBe(false)

    // 主持人也可代按成功 p2 -> p3 -> p4 -> p1
    expect(engine.hostPass().ok).toBe(true)
    expect(engine.currentPlayerId).toBe('p3')
    expect(engine.submitPass('p3').ok).toBe(true)
    expect(engine.submitPass('p4').ok).toBe(true)
    expect(engine.currentPlayerId).toBe('p1')
    expect(engine.streak).toBe(4)
  })

  it('多人打字模式：拒絕空白、標點、超長、非本人與重複詞語（含正規化）', () => {
    const players = makePlayers(3)
    const engine = new WordChainEngine(players, { inputMode: 1, theme: 1, turnSeconds: 15, rounds: 3, first: 0 }, fixedRng([0.1, 0.7]))
    expect(engine.currentPlayerId).toBe('p1')

    // 打字模式不可直接按空交棒按鈕
    expect(engine.submitPass('p1').ok).toBe(false)
    // 空白與純標點不可送出
    expect(engine.submitWord('p1', '   ').ok).toBe(false)
    expect(engine.submitWord('p1', '！，。？').ok).toBe(false)
    // 過長拒絕
    expect(engine.submitWord('p1', '一'.repeat(21)).ok).toBe(false)

    // 正常接詞 p1 -> p2
    const ok1 = engine.submitWord('p1', '聖誕樹')
    expect(ok1.ok).toBe(true)
    expect(engine.currentPlayerId).toBe('p2')
    expect(engine.roundWords.map((w) => w.text)).toEqual(['聖誕樹'])

    // 重複詞彙（夾帶空白標點）拒絕，且只對 p2 顯示錯誤提示
    expect(normalizeWord('  聖 誕 樹！ ')).toBe('聖誕樹')
    const dup = engine.submitWord('p2', '  聖 誕 樹！ ')
    expect(dup.ok).toBe(false)
    expect(dup.reason).toBe('duplicate')
    expect(engine.currentPlayerId).toBe('p2')
    expect(engine.playerView('p2').lastError).toContain('已經接過')
    expect(engine.playerView('p1').lastError).toBe('')

    // 不同詞放行 p2 -> p3
    expect(engine.submitWord('p2', '薑餅人').ok).toBe(true)
    expect(engine.currentPlayerId).toBe('p3')
    expect(engine.roundWords.map((w) => w.text)).toEqual(['聖誕樹', '薑餅人'])

    // 換主題後清空已說詞彙，可重新使用先前詞語
    engine.hostSkipTopic()
    expect(engine.roundWords).toHaveLength(0)
    expect(engine.submitWord('p3', '聖誕樹').ok).toBe(true)
  })

  it('多人逾時記失誤自動進入下一輪，完成所有輪數後正常結算', () => {
    const players = makePlayers(3)
    const engine = new WordChainEngine(players, { inputMode: 0, theme: 2, turnSeconds: 12, rounds: 2, first: 0 }, fixedRng([0.1, 0.3, 0.5, 0.8]))

    // p1 先得 20 分，輪到 p2
    expect(engine.submitPass('p1').ok).toBe(true)
    expect(engine.currentPlayerId).toBe('p2')

    // p2 逾時 -> 失誤 +1、進第 2 輪，接著輪到 p3
    expect(engine.tick(12.1)).toBe('timeout-miss')
    expect(engine.round).toBe(2)
    expect(engine.getPlayerStats('p2').misses).toBe(1)
    expect(engine.currentPlayerId).toBe('p3')
    expect(engine.roundWords).toHaveLength(0)

    // 第 2 輪再逾時：三人都各出棒一次，直接結算
    expect(engine.tick(12.1)).toBe('finished')
    expect(engine.phase).toBe('finished')
    const result = engine.getResult()
    expect(result.scores).toEqual({ p1: 20, p2: 0, p3: 0 })
    expect(result.details?.p3).toContain('失誤 1 次')
  })

  it('支援 8 人連線規格，當前玩家斷線時自動交棒不卡死', () => {
    const players = makePlayers(8)
    const engine = new WordChainEngine(players, { inputMode: 0, theme: 2, turnSeconds: 20, rounds: 5, first: 0 }, fixedRng([0.4, 0.6]))
    expect(engine.currentPlayerId).toBe('p1')
    expect(engine.setOnline('p1', false)).toBe(true)
    expect(engine.currentPlayerId).toBe('p2')
    expect(engine.remainingSec).toBe(20)
    expect(engine.submitPass('p2').ok).toBe(true)
    expect(engine.currentPlayerId).toBe('p3')
    engine.forceFinish()
    expect(Object.keys(engine.getResult().scores)).toHaveLength(8)
  })

  it.each([2, 3, 5, 8])('%i 人：先手抽籤，結束時每人出棒次數都相同', (n) => {
    const players = makePlayers(n)
    const starters = new Set<string>()
    for (let seed = 0; seed < 60; seed++) {
      const random = seededRandom('chain' + seed)
      const engine = new WordChainEngine(players, { rounds: 3, turnSeconds: 12 }, random)
      starters.add(engine.currentPlayerId)
      const turns = new Map(players.map((p) => [p.id, 0]))
      for (let i = 0; i < 400 && engine.phase === 'playing'; i++) {
        const id = engine.currentPlayerId
        turns.set(id, turns.get(id)! + 1)
        if (random() < 0.8) engine.submitPass(id)
        else engine.hostMiss()
      }
      expect(engine.phase).toBe('finished')
      expect(new Set(turns.values()).size, `seed ${seed}：${[...turns.values()]}`).toBe(1)
    }
    expect(starters.size).toBe(n)
  })

  it('補棒時斷線的人會跳過，不會卡住結算', () => {
    const engine = new WordChainEngine(makePlayers(3), { rounds: 2, turnSeconds: 12, first: 0 }, fixedRng([0.1, 0.3]))
    engine.hostMiss()
    engine.submitPass('p2')
    engine.submitPass('p3')
    engine.hostMiss() // p1 第二次出棒，最後一輪結束，p2、p3 各補一次
    expect(engine.phase).toBe('playing')
    expect(engine.currentPlayerId).toBe('p2')
    engine.setOnline('p3', false)
    engine.setOnline('p2', false)
    expect(engine.phase).toBe('finished')
  })
})

it('排行標題列的計分說明靠左接著標題，不會被大螢幕右側的「加入房號」側標蓋住', () => {
  const row = view.slice(0, view.indexOf('id="wc-sidebar-title"')).split('<div').at(-1)!
  expect(view.slice(view.indexOf('id="wc-sidebar-title"'))).toContain('成功 +')
  expect(row).toContain('justify-content:flex-start')
  expect(row).not.toContain('space-between')
})
