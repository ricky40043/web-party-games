import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { answerSeconds, COLORS, MemoryLightsLogic, showSeconds, speedBonus, START_LENGTH } from './logic'

function playAll(g: MemoryLightsLogic, id: string, sec: number) {
  let last = ''
  g.seq.forEach((c) => (last = g.press(id, c, sec)))
  return last
}

describe('025 記憶燈號', () => {
  it('從 3 個開始，每輪在同一串尾端 +1', () => {
    const g = new MemoryLightsLogic(['a'], seededRandom(7))
    g.startRound()
    expect(g.length).toBe(START_LENGTH)
    const first = g.seq.slice()
    g.openInput()
    playAll(g, 'a', 1)
    g.closeRound()
    g.startRound()
    expect(g.length).toBe(START_LENGTH + 1)
    expect(g.seq.slice(0, START_LENGTH)).toEqual(first)
    g.seq.forEach((c) => expect(COLORS).toContain(c))
  })

  it('時間設定：每顆 0.5 秒＋間隔 0.15 秒', () => {
    expect(showSeconds(3)).toBeCloseTo(1.95)
    expect(answerSeconds(3)).toBeCloseTo(4.7)
  })

  it('速度小數：最多 0.8、不會跨到下一個長度、慢於 8 秒為 0', () => {
    expect(speedBonus(0)).toBe(0.8)
    expect(speedBonus(3)).toBe(0.5)
    expect(speedBonus(8)).toBe(0)
    expect(speedBonus(20)).toBe(0)
  })

  it('依序按對過關，按錯一顆出局；出局後輸入不算', () => {
    const g = new MemoryLightsLogic(['a', 'b', 'c'], seededRandom(3))
    g.startRound()
    expect(g.press('a', g.seq[0], 0)).toBe('ignored') // 還在示範
    g.openInput()
    expect(g.press('a', g.seq[0], 0.5)).toBe('ok')
    expect(g.press('a', g.seq[1], 0.8)).toBe('ok')
    expect(g.press('a', g.seq[2], 1)).toBe('pass')
    expect(g.press('a', g.seq[0], 1.2)).toBe('ignored')
    const wrong = COLORS.find((c) => c !== g.seq[0])!
    expect(g.press('b', wrong, 1)).toBe('fail')
    expect(g.press('b', g.seq[0], 1.1)).toBe('ignored')
    expect(g.press('ghost', g.seq[0], 1)).toBe('ignored')
    expect(g.roundSettled()).toBe(false)
    g.closeRound() // c 沒按完 → 出局
    expect(g.status.get('c')).toBe('out')
    expect([...g.alive]).toEqual(['a'])
    expect(g.scores()).toEqual({ a: 3.7, b: 0, c: 0 })
  })

  it('出局者保留分數，存活者繼續；全員出局即結束', () => {
    const g = new MemoryLightsLogic(['a', 'b'], seededRandom(11))
    g.startRound()
    g.openInput()
    playAll(g, 'a', 2)
    playAll(g, 'b', 1)
    expect(g.roundSettled()).toBe(true)
    g.closeRound()
    g.startRound()
    g.openInput()
    expect(g.status.get('a')).toBe('playing')
    playAll(g, 'a', 3) // 4 個過關
    expect(g.press('b', COLORS.find((c) => c !== g.seq[0])!, 1)).toBe('fail')
    g.closeRound()
    expect(g.over).toBe(false)
    g.startRound()
    expect(g.status.get('b')).toBe('out')
    g.openInput()
    expect(g.press('b', g.seq[0], 0)).toBe('ignored')
    g.closeRound()
    expect(g.over).toBe(true)
    const s = g.scores()
    expect(s.a).toBe(4.5)
    expect(s.b).toBe(3.7)
    expect(s.a).toBeGreaterThan(s.b)
    expect(g.details()).toEqual({ a: '記住 4 個燈・4.5 分', b: '記住 3 個燈・3.7 分' })
  })

  it('同長度比速度；同長度同秒數同分', () => {
    const g = new MemoryLightsLogic(['a', 'b', 'c'], seededRandom(5))
    g.startRound()
    g.openInput()
    playAll(g, 'a', 1.5)
    playAll(g, 'b', 4)
    playAll(g, 'c', 1.5)
    const s = g.scores()
    expect(s.a).toBeGreaterThan(s.b)
    expect(s.a).toBe(s.c)
    expect(Math.floor(s.b)).toBe(3)
  })

  it('沒人過關時大家都 0 分', () => {
    const g = new MemoryLightsLogic(['a', 'b'], seededRandom(1))
    g.startRound()
    expect(g.details().a).toBe('還沒過關') // 還沒人出局時，排名列不能寫出局
    g.openInput()
    g.closeRound()
    expect(g.over).toBe(true)
    expect(g.scores()).toEqual({ a: 0, b: 0 })
    expect(g.details().a).toBe('第一輪就出局')
  })
})
