import { describe, expect, it } from 'vitest'
import type { RosterPlayer } from '@/sdk/types'
import {
  Arena1A2BEngine,
  buildRingTargets,
  evaluateGuess,
  generateSecret,
  isValidCode,
} from './logic'

function makePlayers(count: number): RosterPlayer[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `玩家${i + 1}`,
    avatar: '🔐',
    color: 'blue',
    hex: '#38bdf8',
    character: 'fox',
    emoji: '🦊',
  }))
}

function makeSeqRng(values: number[]): () => number {
  let idx = 0
  return () => {
    const v = values[idx % values.length]
    idx++
    return v
  }
}

describe('307-1a2b-arena logic', () => {
  it('xAxB 判定正確涵蓋不重複與可重複數字（3 位與 4 位）', () => {
    // 4 位不重複
    expect(evaluateGuess('1234', '1234')).toEqual({ a: 4, b: 0 })
    expect(evaluateGuess('5678', '1234')).toEqual({ a: 0, b: 0 })
    expect(evaluateGuess('4321', '1234')).toEqual({ a: 0, b: 4 })
    expect(evaluateGuess('1325', '1234')).toEqual({ a: 1, b: 2 })
    expect(evaluateGuess('1243', '1234')).toEqual({ a: 2, b: 2 })

    // 4 位可重複（不可重複計 B）
    expect(evaluateGuess('1111', '1123')).toEqual({ a: 2, b: 0 })
    expect(evaluateGuess('1123', '1111')).toEqual({ a: 2, b: 0 })
    expect(evaluateGuess('1211', '1122')).toEqual({ a: 1, b: 2 })
    expect(evaluateGuess('1221', '1122')).toEqual({ a: 2, b: 2 })
    expect(evaluateGuess('2233', '3212')).toEqual({ a: 1, b: 2 })
    expect(evaluateGuess('7777', '7777')).toEqual({ a: 4, b: 0 })

    // 3 位數
    expect(evaluateGuess('123', '321')).toEqual({ a: 1, b: 2 })
    expect(evaluateGuess('221', '212')).toEqual({ a: 1, b: 2 })
    expect(evaluateGuess('222', '212')).toEqual({ a: 2, b: 0 })
  })

  it('密碼驗證與隨機產生遵守位數與重複選項', () => {
    expect(isValidCode('1234', 4, false)).toBe(true)
    expect(isValidCode('1123', 4, false)).toBe(false)
    expect(isValidCode('1123', 4, true)).toBe(true)
    expect(isValidCode('123', 4, true)).toBe(false)
    expect(isValidCode('12a4', 4, true)).toBe(false)
    expect(isValidCode('789', 3, false)).toBe(true)
    expect(isValidCode('779', 3, false)).toBe(false)
    expect(isValidCode('779', 3, true)).toBe(true)

    const rng = makeSeqRng([0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6])
    for (let i = 0; i < 20; i++) {
      const s4u = generateSecret(4, false, rng)
      expect(isValidCode(s4u, 4, false)).toBe(true)
      const s3d = generateSecret(3, true, rng)
      expect(isValidCode(s3d, 3, true)).toBe(true)
    }
  })

  it('環狀配對讓玩家 i 精準猜測 (i + 1) % n', () => {
    const ring2 = buildRingTargets(['p1', 'p2'])
    expect(ring2.get('p1')).toBe('p2')
    expect(ring2.get('p2')).toBe('p1')

    const ring4 = buildRingTargets(['p1', 'p2', 'p3', 'p4'])
    expect(ring4.get('p1')).toBe('p2')
    expect(ring4.get('p2')).toBe('p3')
    expect(ring4.get('p3')).toBe('p4')
    expect(ring4.get('p4')).toBe('p1')

    const ids8 = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']
    const ring8 = buildRingTargets(ids8)
    ids8.forEach((id, i) => {
      expect(ring8.get(id)).toBe(ids8[(i + 1) % 8])
    })
  })

  it('嚴格防作弊：進行中絕不把對手秘密密碼放進大螢幕或手機視圖', () => {
    const secrets: Record<string, string> = {
      p1: '1357',
      p2: '2468',
      p3: '9012',
      p4: '3579',
    }
    const engine = new Arena1A2BEngine(
      makePlayers(4),
      { digits: 4, setupSeconds: 30, allowDuplicate: 0 },
      makeSeqRng([0.1, 0.3, 0.5, 0.7]),
    )
    for (const [id, code] of Object.entries(secrets)) {
      engine.setSecret(id, code)
    }
    expect(engine.phase).toBe('guessing')

    // 大螢幕公開看板不含任何密碼
    const boardJson = JSON.stringify(engine.publicBoard())
    for (const code of Object.values(secrets)) {
      expect(boardJson).not.toContain(code)
    }

    // 每位玩家的手機視圖只會看到自己密碼，絕不包含其他人的密碼
    for (const [id, mySecret] of Object.entries(secrets)) {
      const view = engine.playerView(id, 200)
      expect(view.mySecret).toBe(mySecret)
      expect(view.targetSecretReveal).toBeNull()
      const serialized = JSON.stringify(view)
      for (const [otherId, otherSecret] of Object.entries(secrets)) {
        if (otherId !== id) {
          expect(serialized).not.toContain(otherSecret)
        }
      }
    }

    // 送出一次猜測後，Live Feed 也不得洩漏具體猜測數字
    const guessStr = '8642'
    const res = engine.submitGuess('p1', guessStr)
    expect(res.ok).toBe(true)
    expect(res.a).toBe(0)
    expect(res.b).toBe(4)
    expect(JSON.stringify(engine.liveFeed)).not.toContain(guessStr)
    expect(JSON.stringify(engine.liveFeed)).not.toContain(secrets.p2)
    expect(engine.playerView('p2').attackerGuessCount).toBe(1)
    expect(engine.playerView('p2').attackerBestText).toBe('0A4B')
  })

  it('setup 倒數結束自動隨機補齊未設定密碼並進入 guessing 階段', () => {
    const engine = new Arena1A2BEngine(
      makePlayers(3),
      { digits: 4, setupSeconds: 20, allowDuplicate: 0 },
      makeSeqRng([0.15, 0.42, 0.77, 0.08, 0.61]),
    )
    expect(engine.setSecret('p1', '0123').ok).toBe(true)
    expect(engine.phase).toBe('setup')
    expect(engine.tick(10)).toBe(false)
    expect(engine.phase).toBe('setup')
    expect(engine.tick(10)).toBe(true)
    expect(engine.phase).toBe('guessing')
    expect(engine.readyCount).toBe(3)
    expect(engine.playerView('p2').hasSecret).toBe(true)
    expect(engine.playerView('p3').hasSecret).toBe(true)
  })

  it('全員破解自動結算 GameResult，並正確計算排名與分數（含重複猜測攔截）', () => {
    const engine = new Arena1A2BEngine(
      makePlayers(3),
      { digits: 4, setupSeconds: 30, allowDuplicate: 0 },
      makeSeqRng([0.2, 0.5, 0.8]),
    )
    engine.setSecret('p1', '1234')
    engine.setSecret('p2', '5678')
    engine.setSecret('p3', '9012')
    expect(engine.phase).toBe('guessing')

    // p1 用 1 次、5 秒破解 p2 (5678)
    engine.tick(5)
    expect(engine.submitGuess('p1', '5678')).toMatchObject({ ok: true, a: 4, b: 0, solved: true })
    expect(engine.phase).toBe('guessing')

    // p2 猜錯後攔截重複猜測，第 2 次、15 秒破解 p3 (9012)
    expect(engine.submitGuess('p2', '1234')).toMatchObject({ ok: true, a: 0, b: 2, solved: false })
    expect(engine.submitGuess('p2', '1234').ok).toBe(false)
    engine.tick(10)
    expect(engine.submitGuess('p2', '9012')).toMatchObject({ ok: true, a: 4, b: 0, solved: true })
    expect(engine.phase).toBe('guessing')

    // p3 用 1 次、25 秒破解 p1 (1234) — 與 p1 同次數但較慢
    engine.tick(10)
    expect(engine.submitGuess('p3', '1234')).toMatchObject({ ok: true, a: 4, b: 0, solved: true, phaseChanged: true })
    expect(engine.phase).toBe('ended')

    // 結算後揭曉對手答案
    expect(engine.playerView('p1').targetSecretReveal).toBe('5678')
    expect(engine.playerView('p2').targetSecretReveal).toBe('9012')
    expect(engine.playerView('p3').targetSecretReveal).toBe('1234')

    const result = engine.getResult()
    expect(result.scores.p1).toBe(1000 - 1 * 20 - 5) // 975
    expect(result.scores.p3).toBe(1000 - 1 * 20 - 25) // 955
    expect(result.scores.p2).toBe(1000 - 2 * 20 - 15) // 945
    expect(result.scores.p1).toBeGreaterThan(result.scores.p3)
    expect(result.scores.p3).toBeGreaterThan(result.scores.p2)
    expect(result.details?.p1).toContain('已破解')
  })

  it('未破解者依最佳 A*100 + B*30 計分，且低於破解成功者', () => {
    const engine = new Arena1A2BEngine(
      makePlayers(3),
      { digits: 4, setupSeconds: 30, allowDuplicate: 1 },
      makeSeqRng([0.1, 0.2, 0.3]),
    )
    engine.setSecret('p1', '1122')
    engine.setSecret('p2', '3344')
    engine.setSecret('p3', '5566')

    engine.tick(4)
    engine.submitGuess('p1', '3344') // 破解：976
    engine.submitGuess('p2', '5577') // 2A0B = 200
    engine.submitGuess('p3', '9911') // 0A2B = 60
    engine.finish()

    const res = engine.getResult()
    expect(res.scores.p1).toBe(976)
    expect(res.scores.p2).toBe(200)
    expect(res.scores.p3).toBe(60)
  })

  it('線上玩家全數破解時可自動結算（離線玩家不卡局）', () => {
    const engine = new Arena1A2BEngine(
      makePlayers(3),
      { digits: 3, setupSeconds: 30, allowDuplicate: 0 },
      makeSeqRng([0.1, 0.4, 0.7]),
    )
    engine.setSecret('p1', '123')
    engine.setSecret('p2', '456')
    engine.setSecret('p3', '789')
    expect(engine.setOnline('p3', false)).toBe(false)
    expect(engine.submitGuess('p1', '456').solved).toBe(true)
    expect(engine.phase).toBe('guessing')
    expect(engine.submitGuess('p2', '789').phaseChanged).toBe(true)
    expect(engine.phase).toBe('ended')
  })
})
