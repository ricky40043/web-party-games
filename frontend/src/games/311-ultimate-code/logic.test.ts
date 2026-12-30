import { describe, expect, it } from 'vitest'
import type { RosterPlayer } from '@/sdk/types'
import { seededRandom } from '@/sdk/random'
import { UltimateCodeEngine } from './logic'

function makePlayers(count: number): RosterPlayer[] {
  const palette = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316']
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `玩家${i + 1}`,
    avatar: '',
    color: `c${i + 1}`,
    hex: palette[i % palette.length],
    character: 'bear',
    emoji: ['🐻', '🦊', '🐰', '🐼', '🐸', '🐯', '🐶', '🐱'][i % 8],
  }))
}

/** 固定隨機值產生器：回傳序列中的值，超過後循環 */
function fixedRng(values: number[]): () => number {
  let idx = 0
  return () => values[idx++ % values.length]
}

describe('311-ultimate-code UltimateCodeEngine', () => {
  it('初始化區間與選項，且炸彈嚴格落在 (1, maxRange) 之間', () => {
    const players = makePlayers(4)
    // r = 0 -> 炸彈應為 2；r = 0.999 -> 炸彈應為 99
    const lowEngine = new UltimateCodeEngine(players, { maxRange: 100, rounds: 3, turnSeconds: 15, first: 0 }, fixedRng([0]))
    expect(lowEngine.min).toBe(1)
    expect(lowEngine.max).toBe(100)
    expect(lowEngine.submitGuess('p1', 2).outcome).toBe('boom')

    const highEngine = new UltimateCodeEngine(players, { maxRange: 100, rounds: 3, turnSeconds: 15, first: 0 }, fixedRng([0.99999]))
    expect(highEngine.submitGuess('p1', 99).outcome).toBe('boom')
  })

  it('嚴格驗證邊界與回合：不允許等於 min/max、範圍外、小數、非當回合玩家', () => {
    const players = makePlayers(3)
    // maxRange=100, r=0.5 -> 2 + floor(0.5 * 98) = 51
    const engine = new UltimateCodeEngine(players, { maxRange: 100, rounds: 2, turnSeconds: 15, first: 0 }, fixedRng([0.5]))

    // 非當回合玩家拒絕
    expect(engine.submitGuess('p2', 30).ok).toBe(false)
    // 等於邊界拒絕
    expect(engine.submitGuess('p1', 1).ok).toBe(false)
    expect(engine.submitGuess('p1', 100).ok).toBe(false)
    // 超出範圍與無效輸入拒絕
    expect(engine.submitGuess('p1', 0).ok).toBe(false)
    expect(engine.submitGuess('p1', -5).ok).toBe(false)
    expect(engine.submitGuess('p1', 150).ok).toBe(false)
    expect(engine.submitGuess('p1', 25.5).ok).toBe(false)
    expect(engine.submitGuess('p1', 'abc').ok).toBe(false)
    expect(engine.min).toBe(1)
    expect(engine.max).toBe(100)
    expect(engine.currentPlayerId()).toBe('p1')

    // 合法縮圈後，新邊界也不允許再次等於
    const r1 = engine.submitGuess('p1', 30)
    expect(r1.ok).toBe(true)
    expect(r1.outcome).toBe('higher')
    expect(engine.min).toBe(30)
    expect(engine.max).toBe(100)
    expect(engine.currentPlayerId()).toBe('p2')

    expect(engine.submitGuess('p2', 30).ok).toBe(false)
    expect(engine.submitGuess('p2', 12).ok).toBe(false)

    const r2 = engine.submitGuess('p2', 75)
    expect(r2.ok).toBe(true)
    expect(r2.outcome).toBe('lower')
    expect(engine.min).toBe(30)
    expect(engine.max).toBe(75)
    expect(engine.submitGuess('p3', 75).ok).toBe(false)
    expect(engine.submitGuess('p3', 80).ok).toBe(false)
  })

  it('嚴格防作弊：guessing 階段絕不洩漏炸彈數字給任何玩家視圖或公開快照', () => {
    const players = makePlayers(4)
    // r = 0.42 -> 2 + floor(0.42 * 98) = 2 + 41 = 43
    const engine = new UltimateCodeEngine(players, { maxRange: 100, rounds: 3, turnSeconds: 15, first: 0 }, fixedRng([0.42]))

    // 進行幾步安全縮圈（避開 43）
    expect(engine.submitGuess('p1', 20).outcome).toBe('higher')
    expect(engine.submitGuess('p2', 80).outcome).toBe('lower')

    for (const p of players) {
      const view = engine.playerView(p.id)
      expect(view.boom).toBeNull()
      const raw = JSON.stringify(view)
      expect(raw).not.toContain('"bomb"')
      expect(raw).not.toContain('43')
    }

    const snap = engine.publicSnapshot()
    expect(snap.boom).toBeNull()
    const snapRaw = JSON.stringify(snap)
    expect(snapRaw).not.toContain('"bomb"')
    expect(snapRaw).not.toContain('43')

    // 引爆當下才揭曉
    const hit = engine.submitGuess('p3', 43)
    expect(hit.outcome).toBe('boom')
    expect(engine.playerView('p3').boom).toMatchObject({ bomb: 43, survived: false })
    expect(engine.playerView('p1').boom).toMatchObject({ bomb: 43, survived: true })
  })

  it('中彈計分正確：中彈者 +0 並 hits++，其餘全員 +100 分', () => {
    const players = makePlayers(4)
    // 第一局炸彈 = 51，第二局炸彈 = 26
    const engine = new UltimateCodeEngine(players, { maxRange: 100, rounds: 2, turnSeconds: 15, first: 0 }, fixedRng([0.5, 0.25]))

    expect(engine.submitGuess('p1', 51).outcome).toBe('boom')
    expect(engine.phase).toBe('boom')
    expect(engine.getPlayerHits('p1')).toBe(1)
    expect(engine.getPlayerScore('p1')).toBe(0)
    expect(engine.getPlayerScore('p2')).toBe(100)
    expect(engine.getPlayerScore('p3')).toBe(100)
    expect(engine.getPlayerScore('p4')).toBe(100)

    // 推進引爆展示倒數進入第 2 局（從中彈者下一位 p2 開始）
    const nextEvt = engine.tick(4)
    expect(nextEvt.event).toBe('next-round')
    expect(engine.round).toBe(2)
    expect(engine.currentPlayerId()).toBe('p2')
    expect(engine.min).toBe(1)
    expect(engine.max).toBe(100)
    // 新局開始時上一局炸彈不得留在當局 playerView
    expect(engine.playerView('p1').boom).toBeNull()
    expect(JSON.stringify(engine.playerView('p1'))).not.toContain('"bomb"')

    // 第 2 局 p2 踩中炸彈 26（2 + floor(0.25 * 98) = 26）
    expect(engine.submitGuess('p2', 26).outcome).toBe('boom')
    expect(engine.getPlayerHits('p2')).toBe(1)
    expect(engine.getPlayerScore('p1')).toBe(100)
    expect(engine.getPlayerScore('p2')).toBe(100)
    expect(engine.getPlayerScore('p3')).toBe(200)
    expect(engine.getPlayerScore('p4')).toBe(200)

    // 結束最後一局
    const endEvt = engine.tick(4)
    expect(endEvt.event).toBe('finished')
    expect(engine.phase).toBe('finished')

    const result = engine.getResult()
    expect(result.scores).toEqual({ p1: 100, p2: 100, p3: 200, p4: 200 })
    expect(result.details?.p3).toContain('中彈 0 次')
    expect(result.details?.p1).toContain('中彈 1 次')

    const standings = engine.getStandings()
    expect(standings[0].score).toBe(200)
    expect(standings[0].rank).toBe(1)
    expect(standings[1].rank).toBe(1)
    expect(standings[2].rank).toBe(3)
  })

  it('逾時會自動代投安全數，且僅剩唯一炸彈時直接引爆避免死結', () => {
    const players = makePlayers(2)
    // 炸彈 = 2 + floor(0.5 * 8) = 6 (maxRange = 10 -> 1..10, 可猜 2..9)
    const engine = new UltimateCodeEngine(players, { maxRange: 10, rounds: 1, turnSeconds: 10, first: 0 }, fixedRng([0.5, 0.2]))

    // 逾時自動代投安全數（不得踩中 6）
    const evt = engine.tick(10.1)
    expect(evt.event).toBe('auto-guess')
    expect(engine.history).toHaveLength(1)
    expect(engine.history[0].auto).toBe(true)
    expect(engine.history[0].guess).not.toBe(6)

    // 手動逼到只剩 5 < n < 7（唯一合法數 6）
    const engine2 = new UltimateCodeEngine(players, { maxRange: 10, rounds: 1, turnSeconds: 10, first: 0 }, fixedRng([0.5]))
    expect(engine2.submitGuess('p1', 5).outcome).toBe('higher')
    expect(engine2.submitGuess('p2', 7).outcome).toBe('lower')
    expect(engine2.availableCount).toBe(1)
    expect(engine2.playerView('p1').onlyOneLeft).toBe(true)

    const boomEvt = engine2.tick(10.1)
    expect(boomEvt.event).toBe('auto-boom')
    expect(engine2.phase).toBe('boom')
    expect(engine2.lastBoom?.bomb).toBe(6)
  })

  it('斷線玩家於尚有在線玩家時自動跳過，不卡住回合', () => {
    const players = makePlayers(3)
    const engine = new UltimateCodeEngine(players, { maxRange: 100, rounds: 1, turnSeconds: 15, first: 0 }, fixedRng([0.5]))
    engine.setOnline('p1', false)
    const evt = engine.tick(1)
    expect(evt.event).toBe('skip-offline')
    expect(engine.currentPlayerId()).toBe('p2')
  })

  it('支援 2～8 人滿編與不同選項，forceFinish 可安全取得 GameResult', () => {
    const eightPlayers = makePlayers(8)
    const engine = new UltimateCodeEngine(eightPlayers, { maxRange: 1000, rounds: 5, turnSeconds: 20, first: 0 }, fixedRng([0.3]))
    expect(engine.turnOrder).toHaveLength(8)
    expect(engine.initialMax).toBe(1000)
    expect(engine.totalRounds).toBe(5)
    expect(engine.turnSeconds).toBe(20)
    expect(engine.submitGuess('p1', 120).ok).toBe(true)
    engine.forceFinish()
    const result = engine.getResult()
    expect(Object.keys(result.scores)).toHaveLength(8)
    expect(Object.keys(result.details ?? {})).toHaveLength(8)
  })

  it('緊張度隨區間縮小嚴格上升，歷史縮圈紀錄完整記錄新區間', () => {
    const players = makePlayers(2)
    // maxRange=100, r=0.5 -> 炸彈 51
    const engine = new UltimateCodeEngine(players, { maxRange: 100, rounds: 1, turnSeconds: 15, first: 0 }, fixedRng([0.5]))
    const t0 = engine.tension
    engine.submitGuess('p1', 25)
    const t1 = engine.tension
    engine.submitGuess('p2', 75)
    const t2 = engine.tension
    engine.submitGuess('p1', 49)
    const t3 = engine.tension
    expect(t1).toBeGreaterThan(t0)
    expect(t2).toBeGreaterThan(t1)
    expect(t3).toBeGreaterThan(t2)
    expect(engine.history).toHaveLength(3)
    expect(engine.history[2]).toMatchObject({
      step: 3,
      playerId: 'p1',
      guess: 49,
      newMin: 49,
      newMax: 75,
      direction: 'higher',
      auto: false,
    })
  })
})

it.each([2, 3, 8])('%i 人：第一位先手由本局亂數決定，機會均等', (n) => {
  const count = new Map<string, number>()
  for (let seed = 0; seed < 400; seed++) {
    const id = new UltimateCodeEngine(makePlayers(n), { maxRange: 100 }, seededRandom('first' + seed)).currentPlayerId()
    count.set(id, (count.get(id) ?? 0) + 1)
  }
  expect(count.size).toBe(n)
  expect(Math.max(...count.values())).toBeLessThan((400 / n) * 1.5)
})
