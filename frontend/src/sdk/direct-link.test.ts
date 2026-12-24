import { InputGate, type DirectRound } from './direct-link'
import type { PlayerInput } from './types'

const round: DirectRound = { roundId: 'r1', gameId: 'g', phase: 'playing', roster: ['a', 'b'] }
const msg = (seq: number, over: Record<string, unknown> = {}) => ({
  gameId: 'g', roundId: 'r1', sequenceNumber: seq, timestamp: 1000, inputType: 'press', continuous: false, inputData: {}, ...over,
})
const relayed = (playerId: string, seq: number, over: Record<string, unknown> = {}) => ({ ...msg(seq, over), playerId, serverTs: 1000 }) as PlayerInput

describe('InputGate', () => {
  it('同一則輸入兩條路都到時只放行一次，不同玩家互不影響', () => {
    const g = new InputGate()
    expect(g.fromDirect('a', msg(1), round, true, 1000)?.sequenceNumber).toBe(1)
    expect(g.fromServer(relayed('a', 1))).toBe(false)
    expect(g.fromServer(relayed('b', 1))).toBe(true)
    expect(g.fromDirect('b', msg(1), round, true, 1000)).toBeNull()
  })

  it('直連中途斷掉，伺服器那份依序補上、不漏不重', () => {
    const g = new InputGate()
    const got: number[] = []
    for (const s of [1, 2, 3]) if (g.fromDirect('a', msg(s), round, true, 1000)) got.push(s)
    for (const s of [1, 2, 3, 4, 5]) if (g.fromServer(relayed('a', s))) got.push(s)
    expect(got).toEqual([1, 2, 3, 4, 5])
  })

  it('身分以連線為準，忽略訊息自報的 playerId', () => {
    expect(new InputGate().fromDirect('a', msg(1, { playerId: 'b' }), round, true, 1000)?.playerId).toBe('a')
  })

  it.each([
    ['過期回合', msg(1, { roundId: 'old' }), round, true, 'a'],
    ['別款遊戲', msg(1, { gameId: 'x' }), round, true, 'a'],
    ['暫停中', msg(1), { ...round, phase: 'paused' }, true, 'a'],
    ['不在名單', msg(1), round, true, 'c'],
    ['已離線', msg(1), round, false, 'a'],
    ['內容過大', msg(1, { inputData: 'x'.repeat(2000) }), round, true, 'a'],
    ['序號不是整數', msg(1.5), round, true, 'a'],
    ['沒有回合', msg(1), null, true, 'a'],
    ['空訊息', null, round, true, 'a'],
  ] as const)('直連拒絕：%s', (_n, raw, r, connected, who) => {
    expect(new InputGate().fromDirect(who, raw, r as DirectRound | null, connected, 1000)).toBeNull()
  })

  it('直連被拒的不佔用序號，伺服器認可的那份仍收得到', () => {
    const g = new InputGate()
    expect(g.fromDirect('a', msg(1), { ...round, phase: 'countdown' }, true, 1000)).toBeNull()
    expect(g.fromServer(relayed('a', 1))).toBe(true)
  })

  it('直連沿用伺服器限速：瞬間最多 40 次，之後每秒 30 次', () => {
    const g = new InputGate()
    let seq = 0
    const burst = (n: number, now: number) => Array.from({ length: n }, () => g.fromDirect('a', msg(++seq), round, true, now)).filter(Boolean).length
    expect(burst(100, 1000)).toBe(40)
    expect(burst(100, 2000)).toBe(30)
  })

  it('換回合後序號重新從 1 算', () => {
    const g = new InputGate()
    g.fromServer(relayed('a', 50))
    expect(g.fromServer(relayed('a', 1, { roundId: 'r2' }))).toBe(true)
  })
})
