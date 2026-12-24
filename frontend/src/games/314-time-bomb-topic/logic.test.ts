import { describe, expect, it } from 'vitest'
import type { RosterPlayer } from '@/sdk/types'
import {
  BOOM_HOLD_SEC,
  FUSE_MAX_SEC,
  FUSE_MIN_SEC,
  getTopicBank,
  normalizeAnswer,
  SURVIVE_SCORE,
  TimeBombEngine,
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

describe('314-time-bomb-topic TimeBombEngine', () => {
  it('話題庫 general 與 christmas 兩組主題皆有豐富且不重複內容', () => {
    const bank = getTopicBank()
    expect(bank.general.length).toBeGreaterThanOrEqual(60)
    expect(bank.christmas.length).toBeGreaterThanOrEqual(12)
    expect(new Set(bank.general.map((t) => t.text)).size).toBe(bank.general.length)
    expect(new Set(bank.christmas.map((t) => t.text)).size).toBe(bank.christmas.length)
    expect(bank.general.every((t) => t.text.trim().length > 0)).toBe(true)
    expect(bank.christmas.every((t) => t.text.trim().length > 0)).toBe(true)
  })

  it('theme 選項正確篩選一般話題、聖誕話題與混合話題', () => {
    const bank = getTopicBank()
    const generalSet = new Set(bank.general.map((t) => t.text))
    const xmasSet = new Set(bank.christmas.map((t) => t.text))
    const players = makePlayers(3)

    const gEngine = new TimeBombEngine(players, { theme: 0, rounds: 3 }, fixedRng([0.1, 0.2, 0.3]))
    expect(generalSet.has(gEngine.topic.text)).toBe(true)

    const xEngine = new TimeBombEngine(players, { theme: 1, rounds: 3 }, fixedRng([0.2, 0.4, 0.6]))
    expect(xmasSet.has(xEngine.topic.text)).toBe(true)

    const mEngine = new TimeBombEngine(players, { theme: 2, rounds: 3 }, fixedRng([0.95, 0.5, 0.1]))
    expect(generalSet.has(mEngine.topic.text) || xmasSet.has(mEngine.topic.text)).toBe(true)
  })

  it('嚴格防作弊：引爆前 playerView 與 publicSnapshot 絕不洩漏精確引信毫秒或秒數，只送 heat 提示', () => {
    const players = makePlayers(4)
    // r = 0.4375 -> fuse = 12 + 0.4375 * 16 = 19.0 秒
    const engine = new TimeBombEngine(players, { inputMode: 0, theme: 2, rounds: 2 }, fixedRng([0.1, 0.4375, 0]))

    // 剛開局 -> calm
    expect(engine.getHeat()).toBe('calm')
    for (const p of players) {
      const view = engine.playerView(p.id)
      expect(view.heat).toBe('calm')
      expect(view.boom).toBeNull()
      const raw = JSON.stringify(view)
      expect(raw).not.toMatch(/fuse|remaining|elapsed|durationMs/i)
      expect(raw).not.toContain('19')
    }
    const snap = engine.publicSnapshot()
    expect(snap.heat).toBe('calm')
    expect(snap.boom).toBeNull()
    expect(JSON.stringify(snap)).not.toMatch(/fuse|remaining|elapsed|durationMs/i)

    // 推進到 9 秒 (~47%) -> warm，仍不洩漏剩餘時間
    const e1 = engine.tick(9)
    expect(e1).toBe('heat-change')
    expect(engine.getHeat()).toBe('warm')
    expect(JSON.stringify(engine.playerView('p1'))).not.toMatch(/fuse|remaining|elapsed/i)

    // 推進到 15 秒 (~79%) -> hot，仍不洩漏剩餘時間
    const e2 = engine.tick(6)
    expect(e2).toBe('heat-change')
    expect(engine.getHeat()).toBe('hot')
    expect(JSON.stringify(engine.publicSnapshot())).not.toMatch(/fuse|remaining|elapsed/i)

    // 再推 4.1 秒 -> 引爆，此時才揭曉引信秒數 19
    const e3 = engine.tick(4.1)
    expect(e3).toBe('boom')
    expect(engine.lastBoom?.fuseDurationSec).toBeCloseTo(19, 1)
    expect(engine.playerView('p1').boom?.fuseDurationSec).toBeCloseTo(19, 1)
  })

  it('口頭模式（inputMode=0）：只有持彈者能交棒，並支援房主大螢幕代按交棒，且拒絕打字送出', () => {
    const players = makePlayers(3)
    // holder idx = 0 -> p1
    const engine = new TimeBombEngine(players, { inputMode: 0, theme: 0, rounds: 2 }, fixedRng([0, 0.5, 0]))
    expect(engine.holderId).toBe('p1')

    // 非持彈者不可交棒
    expect(engine.submitPass('p2').ok).toBe(false)
    expect(engine.holderId).toBe('p1')

    // 口頭模式不可走 submitAnswer
    expect(engine.submitAnswer('p1', '蘋果').ok).toBe(false)

    // 持彈者交棒 p1 -> p2
    expect(engine.submitPass('p1').ok).toBe(true)
    expect(engine.holderId).toBe('p2')
    expect(engine.passCount).toBe(1)

    // 房主代按 p2 -> p3
    expect(engine.hostForcePass().ok).toBe(true)
    expect(engine.holderId).toBe('p3')
    expect(engine.passCount).toBe(2)

    // 循環回 p1
    expect(engine.submitPass('p3').ok).toBe(true)
    expect(engine.holderId).toBe('p1')
  })

  it('打字模式（inputMode=1）：拒絕空白、拒絕口頭空交棒、嚴格防重複（含空白與標點正規化）', () => {
    const players = makePlayers(3)
    const engine = new TimeBombEngine(players, { inputMode: 1, theme: 1, rounds: 2 }, fixedRng([0, 0.5, 0]))
    expect(engine.holderId).toBe('p1')

    // 打字模式不可直接按空交棒按鈕
    expect(engine.submitPass('p1').ok).toBe(false)

    // 空白與純標點不可送出
    expect(engine.submitAnswer('p1', '   ').ok).toBe(false)
    expect(engine.submitAnswer('p1', '！？。').ok).toBe(false)
    expect(engine.holderId).toBe('p1')

    // 合法答案立即傳棒 p1 -> p2
    const r1 = engine.submitAnswer('p1', '聖誕樹')
    expect(r1.ok).toBe(true)
    expect(engine.holderId).toBe('p2')
    expect(engine.answers).toHaveLength(1)

    // 重複答案（即使加空白與標點）必須拒絕且停在 p2
    const dup = engine.submitAnswer('p2', '  聖 誕 樹！ ')
    expect(dup.ok).toBe(false)
    expect(dup.reason).toBe('duplicate')
    expect(engine.holderId).toBe('p2')
    expect(engine.playerView('p2').lastError).toContain('已經講過')
    // 其他人的視圖不會看到錯誤提示
    expect(engine.playerView('p1').lastError).toBe('')

    // 不同答案放行 p2 -> p3
    expect(normalizeAnswer('麋 鹿！')).toBe('麋鹿')
    expect(engine.submitAnswer('p2', '麋鹿').ok).toBe(true)
    expect(engine.holderId).toBe('p3')
    expect(engine.answers.map((a) => a.text)).toEqual(['聖誕樹', '麋鹿'])
  })

  it('爆炸計分與完整回合結束產生正確 GameResult', () => {
    const players = makePlayers(4)
    // Round 1: fuse=12s, holder=p1；Round 2: fuse=12s, holder=p2 (1/4=0.25)
    const engine = new TimeBombEngine(
      players,
      { inputMode: 0, theme: 0, rounds: 2 },
      fixedRng([0, 0, 0, 0, 0, 0.25]),
    )
    expect(engine.holderId).toBe('p1')

    // p1 傳給 p2 -> 炸到 p2！
    expect(engine.submitPass('p1').ok).toBe(true)
    expect(engine.holderId).toBe('p2')
    expect(engine.tick(FUSE_MIN_SEC + 0.1)).toBe('boom')
    expect(engine.lastBoom?.victimId).toBe('p2')
    expect(engine.getPlayerStats('p2').booms).toBe(1)
    expect(engine.getPlayerStats('p2').score).toBe(0)
    expect(engine.getPlayerStats('p1').score).toBe(SURVIVE_SCORE)
    expect(engine.getPlayerStats('p3').score).toBe(SURVIVE_SCORE)
    expect(engine.getPlayerStats('p4').score).toBe(SURVIVE_SCORE)

    // 過完爆炸展示秒數 -> 自動進第 2 回合，並清空上一回合 boom 與已答清單
    expect(engine.tick(BOOM_HOLD_SEC + 0.1)).toBe('next-round')
    expect(engine.round).toBe(2)
    expect(engine.phase).toBe('playing')
    expect(engine.lastBoom).toBeNull()
    expect(engine.answers).toHaveLength(0)

    // 第 2 回合引信歸零 -> 炸到目前持彈者
    const victim2 = engine.holderId
    expect(engine.tick(FUSE_MAX_SEC + 1)).toBe('boom')
    expect(engine.lastBoom?.victimId).toBe(victim2)

    // 結束最後一回合 -> finished
    expect(engine.tick(BOOM_HOLD_SEC + 0.1)).toBe('finished')
    expect(engine.phase).toBe('finished')

    const result = engine.getResult()
    expect(Object.keys(result.scores)).toEqual(['p1', 'p2', 'p3', 'p4'])
    const expectedTotal = SURVIVE_SCORE * (players.length - 1) * 2
    const actualTotal = Object.values(result.scores).reduce((sum, s) => sum + s, 0)
    expect(actualTotal).toBe(expectedTotal)
    expect(result.details?.p2).toContain('爆炸')
    expect(result.details?.p1).toContain('傳棒 1 次')
  })

  it('支援 2～8 人規格，持彈者斷線時自動交棒不卡死', () => {
    const players = makePlayers(8)
    const engine = new TimeBombEngine(players, { inputMode: 0, theme: 2, rounds: 3 }, fixedRng([0.1, 0.5, 0]))
    expect(engine.holderId).toBe('p1')
    expect(engine.setOnline('p1', false)).toBe(true)
    expect(engine.holderId).toBe('p2')
    engine.forceFinish()
    const result = engine.getResult()
    expect(Object.keys(result.scores)).toHaveLength(8)
  })
})
