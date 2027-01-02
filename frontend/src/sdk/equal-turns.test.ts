import { describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive } from 'vue'
import { RhythmWordChainEngine } from '@/games/315-rhythm-word-chain/logic'
import RhythmChainPhone from '@/games/315-rhythm-word-chain/RhythmChainPhone.vue'
import { WordChainEngine } from '@/games/317-word-chain-arena/logic'
import WordChainPhone from '@/games/317-word-chain-arena/WordChainPhone.vue'
import { seededRandom } from './random'
import type { RosterPlayer } from './types'

const roster = (n: number): RosterPlayer[] => Array.from({ length: n }, (_, i) => ({
  id: `p${i}`, name: `玩家${i}`, avatar: '', color: 'red', hex: '#f00', character: 'bear', emoji: '🐻',
}))

/** 兩款共用的操作介面；limit 為 index.ts 的強制結算時間 */
const games = [
  {
    name: '315', limit: 298, options: [{ bpm: 80, answerBeats: 8 }, { bpm: 100, answerBeats: 4 }, { bpm: 140, answerBeats: 6 }],
    make: (n: number, o: object, r: () => number) => new RhythmWordChainEngine(roster(n), o, r),
    active: (g: any) => g.activePlayerId as string,
  },
  {
    // 5 輪加上很少失誤，會走到時間上限；2 輪則由失誤次數結束
    name: '317', limit: 298, options: [{ turnSeconds: 20, rounds: 5 }, { turnSeconds: 12, rounds: 3 }, { turnSeconds: 8, rounds: 2 }],
    make: (n: number, o: object, r: () => number) => new WordChainEngine(roster(n), o, r),
    active: (g: any) => g.currentPlayerId as string,
  },
]
const turnsOf = (g: any, id: string) => { const s = g.getPlayerStats(id); return s.passes + s.misses }

interface Play { skill: number; hook?: (g: any, t: number) => void; dt?: number }
/** 照主迴圈推進：每人 1～4 秒後過關，或放到逾時。回傳結束時間 */
function play(game: typeof games[number], g: any, random: () => number, { skill, hook, dt = 0.05 }: Play): number {
  let who = ''
  let turn = -1
  let act = 0
  for (let t = 0; t < 330; t += dt) {
    if (g.phase === 'finished') return t
    if (t >= game.limit) { g.forceFinish(); return t }
    g.timeLeft = game.limit - t
    hook?.(g, t)
    if (g.phase === 'finished') return t
    const id = game.active(g)
    const count = turnsOf(g, id)
    if (id !== who || count !== turn) { who = id; turn = count; act = random() < skill ? t + 0.8 + random() * 1.2 : Infinity }
    if (t >= act) { act = Infinity; expect(g.submitPass(id).ok).toBe(true) } else g.tick(dt)
  }
  throw new Error('沒有結束')
}

describe.each(games)('$name 每人出手次數相同', (game) => {
  it.each([2, 3, 4, 5, 6, 7, 8])('%i 人：打到時間上限或輪數用完，次數都相同', (n) => {
    for (const [k, options] of game.options.entries()) for (const skill of [0, 0.7, 1]) for (let seed = 0; seed < 4; seed++) {
      const random = seededRandom(`${game.name}-${k}-${skill}-${seed}`)
      const g = game.make(n, options, random)
      const end = play(game, g, random, { skill })
      const turns = roster(n).map((p) => turnsOf(g, p.id))
      expect(new Set(turns).size, `${JSON.stringify(options)} 技巧 ${skill} seed ${seed}：${turns}`).toBe(1)
      expect(turns[0]).toBeGreaterThan(0)
      expect(end).toBeLessThan(game.limit)
    }
  })

  it.each([2, 3, 5, 8])('%i 人：中途離線再回來會補齊，不卡住也不多算', (n) => {
    for (let seed = 0; seed < 12; seed++) {
      const random = seededRandom(`rejoin-${seed}`)
      const g = game.make(n, game.options[1], random)
      const at = 5 + random() * 60
      const back = at + 1 + random() * 15
      const end = play(game, g, random, { skill: 0.9, hook: (e, t) => { e.setOnline('p1', !(t >= at && t < back)) } })
      const turns = roster(n).map((p) => turnsOf(g, p.id))
      expect(new Set(turns).size, `seed ${seed}：${turns}`).toBe(1)
      expect(end).toBeLessThan(game.limit)
      const total = turns.reduce((a, b) => a + b, 0)
      const { details } = g.getResult() as { details: Record<string, string> }
      expect(details.p1).toContain(`${turns[1]} 次`)
      expect(roster(n).reduce((a, p) => a + g.getPlayerStats(p.id).score, 0)).toBeLessThanOrEqual(total * 100)
    }
  })

  it('離線沒回來的人不擋結算，其他人次數相同', () => {
    for (let seed = 0; seed < 8; seed++) {
      const random = seededRandom(`left-${seed}`)
      const g = game.make(4, game.options[1], random)
      play(game, g, random, { skill: 0.9, hook: (e, t) => { if (t >= 30) e.setOnline('p2', false) } })
      expect(new Set(['p0', 'p1', 'p3'].map((id) => turnsOf(g, id))).size).toBe(1)
      expect(turnsOf(g, 'p2')).toBeLessThanOrEqual(turnsOf(g, 'p0'))
    }
  })

  it('全員離線時停住，有人回來由回來的人接手', () => {
    const g: any = game.make(3, { ...game.options[1], first: 0 }, () => 0.5)
    for (const p of roster(3)) g.setOnline(p.id, false)
    for (let i = 0; i < 2000; i++) g.tick(0.05)
    expect(roster(3).map((p) => turnsOf(g, p.id))).toEqual([0, 0, 0])
    g.setOnline('p1', true)
    expect(game.active(g)).toBe('p1')
    expect(g.submitPass('p1').ok).toBe(true)
    expect(g.phase).toBe('playing')
  })

  it('主持人提早結算：先補齊；已相同就立刻結束；補齊中再按一次立即結束', () => {
    const make = (): any => game.make(3, { ...game.options[1], first: 0 }, () => 0.5)
    const g = make()
    g.submitPass('p0')
    expect(g.requestFinish()).toBe(false)
    expect(g.closing).toBe(true)
    expect(game.active(g)).toBe('p1')
    expect(g.submitPass('p0').ok).toBe(false)
    g.submitPass('p1')
    g.submitPass('p2')
    expect(g.phase).toBe('finished')
    expect(g.submitPass('p2').ok).toBe(false)
    expect(roster(3).map((p) => turnsOf(g, p.id))).toEqual([1, 1, 1])

    const even = make()
    for (const id of ['p0', 'p1', 'p2']) even.submitPass(id)
    expect(even.requestFinish()).toBe(true)

    const twice = make()
    twice.submitPass('p0')
    twice.requestFinish()
    expect(twice.requestFinish()).toBe(true)
    expect(twice.phase).toBe('finished')
  })

  it('補齊時剩下的人都離線，直接結算', () => {
    const g: any = game.make(3, { ...game.options[1], first: 0 }, () => 0.5)
    g.submitPass('p0')
    g.requestFinish()
    g.setOnline('p2', false)
    g.setOnline('p1', false)
    expect(g.phase).toBe('finished')
  })

  it('主持人在最後一圈一直換題，也不會讓後面的人補不完', () => {
    const random = seededRandom('skip')
    const g = game.make(8, game.options[0], random)
    let last = 0
    const end = play(game, g, random, { skill: 0, hook: (e, t) => { if (t - last >= 3 && t > 60) { last = t; e.hostSkipTopic() } } })
    expect(end).toBeLessThan(game.limit)
    expect(new Set(roster(8).map((p) => turnsOf(g, p.id))).size).toBe(1)
  })
})

it.each([
  ['315', RhythmChainPhone, 'rhythmChainView', () => new RhythmWordChainEngine(roster(2), { first: 0 }), 'turnSeq'],
  ['317', WordChainPhone, 'wordChainView', () => new WordChainEngine(roster(2), { first: 0 }), 'totalWordCount'],
] as const)('%s 手機：連續輪到自己時，連點兩下只送一次，稍後可再按', async (_, phone, key, make, counter) => {
  vi.useFakeTimers()
  const discrete = vi.fn()
  const base = make().playerView('p0') as any
  const state = reactive({ [key]: { ...base, [counter]: 1 } }) as any
  const root = document.createElement('div')
  const app = createApp({ render: () => h(phone as any, { sender: { discrete }, state, config: { type: 'single-button' }, disabled: false }) })
  app.mount(root)
  const tap = async () => {
    [...root.querySelectorAll('button')].find((b) => /過關|交棒|接詞成功|下一棒/.test(b.textContent ?? ''))!.click()
    await nextTick()
  }
  await tap()
  expect(discrete).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(80)
  state[key] = { ...base, [counter]: 2 }
  await nextTick()
  await tap()
  expect(discrete).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(500)
  await tap()
  expect(discrete).toHaveBeenCalledTimes(2)
  app.unmount()
  vi.useRealTimers()
})
