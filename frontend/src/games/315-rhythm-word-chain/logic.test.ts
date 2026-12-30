import { describe, expect, it } from 'vitest'
import type { RosterPlayer } from '@/sdk/types'
import { seededRandom } from '@/sdk/random'
import {
  getMergedTopics,
  getTopicBank,
  normalizeWord,
  PASS_SCORE,
  RhythmWordChainEngine,
  TURN_GRACE_SEC,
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

describe('315-rhythm-word-chain RhythmWordChainEngine', () => {
  it('完整抽出原版經典 30 題與聖誕 12 題，合併池去重無空白', () => {
    const bank = getTopicBank()
    expect(bank.classic).toHaveLength(30)
    expect(bank.christmas).toHaveLength(12)
    expect(bank.classic.map((t) => t.text)).toContain('夜市小吃')
    expect(bank.classic.map((t) => t.text)).toContain('超級英雄')
    expect(bank.christmas.map((t) => t.text)).toContain('聖誕老公公')
    expect(bank.christmas.map((t) => t.text)).toContain('溫暖的東西')

    const merged = getMergedTopics()
    expect(merged).toHaveLength(41) // 甜點同時存在於經典與聖誕，合併後去重為 41 題
    expect(new Set(merged.map((t) => normalizeWord(t.text))).size).toBe(41)
  })

  it('1 人單機主持模式：不自動掉拍結束、持續循環拍點並累加分數／連擊／接龍次數', () => {
    const solo = makePlayers(1)
    const engine = new RhythmWordChainEngine(solo, { bpm: 120, answerBeats: 4, inputMode: 0, first: 0 }, fixedRng([0.1, 0.3]))
    expect(engine.isSolo).toBe(true)
    expect(engine.beatIntervalSec).toBeCloseTo(0.5, 5)
    expect(engine.activePlayerId).toBe('p1')

    // 推進超過 10 拍（超過兩整個小節），單機模式絕不記失誤或結束
    for (let i = 0; i < 10; i++) {
      const outcome = engine.tick(0.5)
      expect(outcome.advancedBeat).toBe(true)
      expect(outcome.timedOut).toBe(false)
    }
    expect(engine.phase).toBe('playing')
    expect(engine.totalMisses).toBe(0)
    expect(engine.getPlayerStats('p1').misses).toBe(0)

    // 大螢幕主持連按過關 3 次 -> +300 分、連擊 3、接龍 3
    expect(engine.hostPass().ok).toBe(true)
    expect(engine.hostPass().ok).toBe(true)
    expect(engine.submitPass('p1').ok).toBe(true)
    expect(engine.getPlayerStats('p1').score).toBe(3 * PASS_SCORE)
    expect(engine.combo).toBe(3)
    expect(engine.bestCombo).toBe(3)
    expect(engine.chainCount).toBe(3)
    expect(engine.currentBeat).toBe(1)
    expect(engine.activePlayerId).toBe('p1')

    // 單機模式手動記失誤 -> 連擊歸零但仍維持 playing
    expect(engine.hostMiss().ok).toBe(true)
    expect(engine.phase).toBe('playing')
    expect(engine.combo).toBe(0)
    expect(engine.bestCombo).toBe(3)
    expect(engine.totalMisses).toBe(1)
    expect(engine.activePlayerId).toBe('p1')
  })

  it('1 人單機打字模式：一樣檢查空白與重複答案並維持答過清單', () => {
    const solo = makePlayers(1)
    const engine = new RhythmWordChainEngine(solo, { bpm: 100, answerBeats: 4, inputMode: 1, first: 0 }, fixedRng([0.2]))
    expect(engine.submitPass('p1').ok).toBe(false)
    expect(engine.submitAnswer('p1', '   ').ok).toBe(false)
    expect(engine.submitAnswer('p1', '珍珠奶茶').ok).toBe(true)
    expect(engine.submitAnswer('p1', ' 珍 珠 奶 茶！ ').reason).toBe('duplicate')
    expect(engine.topicWords.map((w) => w.text)).toEqual(['珍珠奶茶'])
    expect(engine.playerView('p1').lastError).toContain('已經接過')

    // 換一題後清空本題重複清單
    expect(engine.hostSkipTopic().ok).toBe(true)
    expect(engine.topicChainCount).toBe(0)
    expect(engine.submitAnswer('p1', '珍珠奶茶').ok).toBe(true)
    expect(engine.chainCount).toBe(2)
  })

  it('多人連線模式：依 BPM 精準推進節拍、最後一拍寬限後自動記失誤換下一位', () => {
    const players = makePlayers(4)
    const engine = new RhythmWordChainEngine(players, { bpm: 100, answerBeats: 4, inputMode: 0, first: 0 }, fixedRng([0.4]))
    expect(engine.isSolo).toBe(false)
    expect(engine.beatIntervalSec).toBeCloseTo(0.6, 5)
    expect(engine.currentBeat).toBe(1)
    expect(engine.activePlayerId).toBe('p1')

    // 前 3 次推進：1 -> 2 -> 3 -> 4
    expect(engine.tick(0.6).currentBeat).toBe(2)
    expect(engine.tick(0.6).currentBeat).toBe(3)
    const lastBeat = engine.tick(0.6)
    expect(lastBeat.currentBeat).toBe(4)
    expect(lastBeat.isLastBeat).toBe(true)
    expect(lastBeat.timedOut).toBe(false)

    // 滿 4 拍進入寬限緩衝，尚未直接記失誤
    const enterGrace = engine.tick(0.6)
    expect(enterGrace.timedOut).toBe(false)

    // 超過寬限秒數 -> p1 自動掉拍記失誤、連擊歸零並輪到 p2
    const timeoutOutcome = engine.tick(TURN_GRACE_SEC + 0.01)
    expect(timeoutOutcome.timedOut).toBe(true)
    expect(timeoutOutcome.missedPlayerId).toBe('p1')
    expect(engine.getPlayerStats('p1').misses).toBe(1)
    expect(engine.totalMisses).toBe(1)
    expect(engine.combo).toBe(0)
    expect(engine.activePlayerId).toBe('p2')
    expect(engine.currentBeat).toBe(1)
  })

  it('多人模式順序接龍與權限檢查：非當前玩家無法送出，換一題保留連擊並重置拍數', () => {
    const players = makePlayers(3)
    const engine = new RhythmWordChainEngine(players, { bpm: 80, answerBeats: 6, inputMode: 0, first: 0 }, fixedRng([0.1, 0.2, 0.5]))

    expect(engine.submitPass('p2').ok).toBe(false)
    expect(engine.activePlayerId).toBe('p1')

    expect(engine.submitPass('p1').ok).toBe(true)
    expect(engine.activePlayerId).toBe('p2')
    expect(engine.getPlayerStats('p1').score).toBe(PASS_SCORE)
    expect(engine.combo).toBe(1)

    // 推進幾拍再換題，拍數歸 1 且連擊保留
    engine.tick(0.75)
    expect(engine.currentBeat).toBe(2)
    const prevTopic = engine.topic.text
    expect(engine.hostSkipTopic().ok).toBe(true)
    expect(engine.topic.text).not.toBe(prevTopic)
    expect(engine.currentBeat).toBe(1)
    expect(engine.combo).toBe(1)

    // 繼續依序接龍 p2 -> p3 -> p1
    expect(engine.submitPass('p2').ok).toBe(true)
    expect(engine.activePlayerId).toBe('p3')
    expect(engine.hostPass().ok).toBe(true)
    expect(engine.activePlayerId).toBe('p1')
    expect(engine.bestCombo).toBe(3)
  })

  it('支援 2～8 人規格、斷線跳過當前玩家與正確 GameResult 結算', () => {
    const players = makePlayers(8)
    const engine = new RhythmWordChainEngine(players, { bpm: 140, answerBeats: 8, inputMode: 0, first: 0 }, fixedRng([0.2]))
    expect(engine.activePlayerId).toBe('p1')
    expect(engine.setOnline('p1', false)).toBe(true)
    expect(engine.activePlayerId).toBe('p2')

    expect(engine.submitPass('p2').ok).toBe(true)
    engine.forceFinish()
    expect(engine.phase).toBe('finished')
    expect(engine.submitPass('p3').ok).toBe(false)
    expect(engine.hostPass().ok).toBe(false)

    const result = engine.getResult()
    expect(Object.keys(result.scores)).toHaveLength(8)
    expect(result.scores.p2).toBe(PASS_SCORE)
    expect(result.scores.p1).toBe(0)
    expect(result.details?.p2).toContain('接龍 1 次')
  })

  it('非法選項安全退回預設值，防禦空玩家陣列不崩潰', () => {
    const engine = new RhythmWordChainEngine([], { bpm: 999, answerBeats: 99, inputMode: 0 })
    expect(engine.isSolo).toBe(true)
    expect(engine.bpm).toBe(100)
    expect(engine.answerBeats).toBe(4)
    expect(engine.tick(1).timedOut).toBe(false)
    expect(engine.hostPass().ok).toBe(true)
    expect(engine.hostSkipTopic().ok).toBe(true)
    expect(engine.hostMiss().ok).toBe(true)
    engine.forceFinish()
    expect(engine.getResult().scores).toEqual({})
  })
})

it('局中只按分數排名，同分即使失誤、最佳連擊不同也並列，下一位跳號', () => {
  const g = new RhythmWordChainEngine(makePlayers(3), {}, () => .5)
  Object.assign(g.getPlayerStats('p1'), {score:200,bestCombo:1,misses:2})
  Object.assign(g.getPlayerStats('p2'), {score:200,bestCombo:2,misses:0})
  Object.assign(g.getPlayerStats('p3'), {score:100,bestCombo:1,misses:0})
  const scores = g.getResult().scores
  expect(g.getStandings().map(p=>p.rank)).toEqual([1,1,3])
  for (const row of g.getStandings()) expect(row.score).toBe(scores[row.id])
  expect(g.getStandings().find(p=>p.id==='p1')).toMatchObject({bestCombo:1,misses:2})
})

it.each([2, 3, 8])('%i 人：第一位先手由本局亂數決定，機會均等', (n) => {
  const count = new Map<string, number>()
  for (let seed = 0; seed < 400; seed++) {
    const id = new RhythmWordChainEngine(makePlayers(n), {}, seededRandom('first' + seed)).activePlayerId
    count.set(id, (count.get(id) ?? 0) + 1)
  }
  expect(count.size).toBe(n)
  expect(Math.max(...count.values())).toBeLessThan((400 / n) * 1.5)
})
