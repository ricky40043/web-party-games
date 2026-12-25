import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ServerClock } from './clock'
import { InputSender } from './input'
import { seededRandom } from './random'

describe('InputSender', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers()
  })
  afterEach(() => void vi.useRealTimers())

  it('離散事件立即送、序號遞增、帶齊協定欄位', () => {
    const sent: any[] = []
    const s = new InputSender('g', 'r', (_t, d) => sent.push(d))
    s.discrete('press')
    s.discrete('press', { id: 'a' })
    expect(sent.map((d) => d.sequenceNumber)).toEqual([1, 2])
    expect(sent[1]).toMatchObject({ gameId: 'g', roundId: 'r', inputType: 'press', continuous: false, inputData: { id: 'a' } })
    expect(typeof sent[0].timestamp).toBe('number')
  })

  it('keeps the real event time when the visual thread dispatches a beat late', () => {
    const sent: Record<string, unknown>[] = []
    const clock = new ServerClock()
    vi.spyOn(clock, 'now').mockReturnValue(5000)
    const sender = new InputSender('g', 'r', (_type, input) => sent.push(input), 25, clock)
    vi.advanceTimersByTime(200)
    sender.discrete('beat', { lane: 0 }, performance.now() - 77)
    sender.discrete('beat', { lane: 0 }, performance.now() - 1400)
    // performance.now() keeps moving between the two calls, so allow a few ms.
    expect(sent[0].timestamp as number).toBeCloseTo(4923, -1)
    expect(sent[1].timestamp).toBe(5000)
  })

  it('連續輸入以 25Hz 合併，只送最新狀態', () => {
    const sent: any[] = []
    const s = new InputSender('g', 'r', (_t, d) => sent.push(d))
    for (let i = 0; i < 100; i++) s.continuous('axis', { x: i / 100, y: 0 }) // 一瞬間 100 筆
    vi.advanceTimersByTime(40)
    expect(sent).toHaveLength(1)
    expect(sent[0].inputData.x).toBe(0.99)
    vi.advanceTimersByTime(1000) // 狀態沒變：只有 250ms 心跳
    expect(sent.length).toBeLessThanOrEqual(6)
    s.stop()
    const n = sent.length
    vi.advanceTimersByTime(1000)
    expect(sent).toHaveLength(n)
  })

  it('歸零後不再送心跳', () => {
    const sent: any[] = []
    const s = new InputSender('g', 'r', (_t, d) => sent.push(d))
    s.continuous('axis', { x: 0, y: 0 })
    vi.advanceTimersByTime(40)
    const n = sent.length
    vi.advanceTimersByTime(2000)
    expect(sent).toHaveLength(n)
    s.stop()
  })
})

describe('ServerClock', () => {
  it('以 RTT 最小的樣本估 offset', () => {
    const c = new ServerClock()
    c.addSample(1000, 5100, 1200) // rtt 200
    c.addSample(2000, 6020, 2040) // rtt 40 → offset = 6020+20-2040 = 4000
    expect(c.offset).toBe(4000)
    expect(c.now(3000)).toBe(7000)
  })
})

describe('seededRandom', () => {
  it('同種子同序列', () => {
    const a = seededRandom('abc')
    const b = seededRandom('abc')
    expect([a(), a(), a()]).toEqual([b(), b(), b()])
    expect(seededRandom('x')()).not.toBe(seededRandom('y')())
  })
})

describe('手機重新整理或重連後，同回合的序號不能倒退', () => {
  beforeEach(() => localStorage.clear())
  const seqs = (gameId: string, roundId: string, n: number) => {
    const out: number[] = []
    const s = new InputSender(gameId, roundId, (_t, d) => out.push(Number(d.sequenceNumber)))
    for (let i = 0; i < n; i++) s.discrete('press')
    s.stop()
    return out
  }
  it.each(['001-mash-sprint', '026-jump-rope', '119-trike-dash'])('%s', (gameId) => {
    const before = seqs(gameId, 'round-x', 1234)
    expect(before).toEqual([...before].sort((a, b) => a - b))
    expect(new Set(before).size).toBe(1234)
    expect(seqs(gameId, 'round-x', 1)[0]).toBeGreaterThan(before[before.length - 1])
  })
  it('新回合從 1 開始', () => {
    seqs('g', 'round-1', 5)
    expect(seqs('g', 'round-2', 2)).toEqual([1, 2])
  })
  it('瀏覽器禁用儲存空間時仍能送出，且同一分頁內不倒退', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied') })
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied') })
    try {
      const before = seqs('g', 'round-3', 3)
      expect(seqs('g', 'round-3', 1)[0]).toBeGreaterThan(before[2])
    } finally {
      get.mockRestore()
      set.mockRestore()
    }
  })
})
