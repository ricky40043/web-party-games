import { describe, expect, it, vi } from 'vitest'
import { GameRuntime } from './runtime'
import type { GameContext, MiniGame, PlayerInput, ResolvedGame } from './types'

function fakeGame(make: (ctx: GameContext, calls: string[]) => Partial<MiniGame>) {
  const calls: string[] = []
  let ctxRef: GameContext | null = null
  const def = {
    gameId: 'test',
    instructions: ['a', 'b'],
    thumbnail: 'x',
    controller: { type: 'single-button' },
    scoring: {},
    meta: { duration: 5 } as any,
    create: (ctx: GameContext) => {
      ctxRef = ctx
      const base: MiniGame = {
        initialize: () => void calls.push('initialize'),
        loadAssets: async () => void calls.push('loadAssets'),
        start: () => void calls.push('start'),
        onPlayerInput: () => void calls.push('input'),
        update: () => {},
        pause: () => void calls.push('pause'),
        resume: () => void calls.push('resume'),
        onPlayerDisconnected: (id) => void calls.push(`disconnected:${id}`),
        getResult: () => null,
        destroy: () => void calls.push('destroy'),
      }
      return { ...base, ...make(ctx, calls) }
    },
  } as unknown as ResolvedGame
  return { def, calls, ctx: () => ctxRef! }
}

function makeRuntime(def: ResolvedGame, onResult = vi.fn()) {
  const frames = new Map<number, FrameRequestCallback>()
  let id = 0
  const stage = document.createElement('div')
  const rt = new GameRuntime({
    game: def,
    roundId: 'round-1',
    practice: false,
    players: [{ id: 'p1', name: 'A', avatar: '', color: 'red', hex: '#f00', character: 'cat', emoji: '🐱' }],
    stage,
    sendToPlayers: vi.fn(),
    onResult,
    raf: (cb) => {
      frames.set(++id, cb)
      return id
    },
    caf: (i) => void frames.delete(i),
  })
  return { rt, frames, stage, onResult }
}

const input = (over: Partial<PlayerInput> = {}): PlayerInput => ({
  playerId: 'p1',
  gameId: 'test',
  roundId: 'round-1',
  sequenceNumber: 1,
  timestamp: Date.now(),
  serverTs: Date.now(),
  inputType: 'press',
  continuous: false,
  inputData: {},
  ...over,
})

describe('GameRuntime', () => {
  it('依序呼叫生命週期，start 前的輸入被忽略', async () => {
    const { def, calls } = fakeGame(() => ({}))
    const { rt } = makeRuntime(def)
    await rt.init()
    rt.input(input())
    rt.start()
    rt.input(input())
    rt.input(input({ roundId: 'other' })) // 別的回合
    rt.pause()
    rt.input(input()) // 暫停中
    rt.resume()
    rt.playerConnection('p1', false)
    rt.destroy()
    expect(calls).toEqual(['initialize', 'loadAssets', 'start', 'input', 'pause', 'resume', 'disconnected:p1', 'destroy'])
  })

  it('init 完成前就收到 start，會等載入完再開始', async () => {
    const { def, calls } = fakeGame(() => ({}))
    const { rt } = makeRuntime(def)
    const p = rt.init()
    rt.start()
    expect(calls).not.toContain('start')
    await p
    expect(calls).toContain('start')
  })

  it('destroy 會回收所有 timer、listener、frame 與畫布', async () => {
    const addSpy = vi.spyOn(window, 'addEventListener')
    const removeSpy = vi.spyOn(window, 'removeEventListener')
    const { def, ctx } = fakeGame((c) => ({
      initialize: () => {
        c.createCanvas()
        c.setTimeout(() => {}, 10_000)
        c.setInterval(() => {}, 1000)
        c.addListener(window, 'keydown', () => {})
        c.requestFrame(() => {})
        c.after(3, () => {})
      },
    }))
    const { rt, frames, stage } = makeRuntime(def)
    await rt.init()
    rt.start()
    expect(rt.resourceCount()).toBeGreaterThanOrEqual(4)
    expect(stage.querySelector('canvas')).not.toBeNull()
    expect(ctx()).toBeTruthy()
    rt.destroy()
    expect(rt.resourceCount()).toBe(0)
    expect(frames.size).toBe(0)
    expect(stage.childElementCount).toBe(0)
    const added = addSpy.mock.calls.filter((c) => c[0] === 'keydown').length
    const removed = removeSpy.mock.calls.filter((c) => c[0] === 'keydown').length
    expect(removed).toBe(added)
  })

  it('ctx.after 跟著遊戲時間走，暫停時不會觸發', async () => {
    const fired: number[] = []
    const { def } = fakeGame((c) => ({ start: () => void c.after(1, () => fired.push(c.gameTime())) }))
    const { rt } = makeRuntime(def)
    await rt.init()
    rt.start()
    rt.step(0.5)
    rt.pause()
    rt.step(5) // 暫停中，不前進
    expect(fired).toHaveLength(0)
    rt.resume()
    rt.step(0.6)
    expect(fired).toHaveLength(1)
    expect(fired[0]).toBeCloseTo(1.1)
  })

  it('結果只送出一次', async () => {
    let done = false
    const { def } = fakeGame(() => ({ getResult: () => (done ? { scores: { p1: 3 } } : null) }))
    const { rt, onResult } = makeRuntime(def)
    await rt.init()
    rt.start()
    rt.step(0.1)
    done = true
    rt.step(0.1)
    rt.step(0.1)
    expect(onResult).toHaveBeenCalledTimes(1)
    expect(onResult).toHaveBeenCalledWith({ scores: { p1: 3 } })
  })

  it('低 FPS 仍按實際時間前進，單次物理步長有限', async () => {
    const updates: number[] = []
    const { def } = fakeGame(() => ({ update: (dt) => { updates.push(dt) } }))
    const { rt, frames } = makeRuntime(def)
    await rt.init()
    rt.start()
    for (let i = 0; i <= 5; i++) {
      const [id, cb] = [...frames.entries()][0]
      frames.delete(id)
      cb(1000 + i * 200)
    }
    expect(updates.at(-1)).toBeCloseTo(0.1)
    expect(rt.ctx.gameTime()).toBeCloseTo(1 + 1 / 60)
    rt.destroy()
  })

  it('倒數暫停後可正常開始', async () => {
    const { def, calls } = fakeGame(() => ({}))
    const { rt } = makeRuntime(def)
    await rt.init()
    rt.pause()
    rt.start()
    expect(rt.isStarted).toBe(false)
    rt.resume()
    rt.start()
    rt.step(0.5)
    expect(rt.ctx.gameTime()).toBeCloseTo(0.5)
    expect(calls).not.toContain('pause')
    rt.destroy()
  })

  it('inputTime：時鐘不可信時退回伺服器時間', async () => {
    const { def, ctx } = fakeGame(() => ({}))
    const { rt } = makeRuntime(def)
    await rt.init()
    const c = ctx()
    expect(c.inputTime(input({ timestamp: 1000, serverTs: 1040 }))).toBe(1000)
    expect(c.inputTime(input({ timestamp: 5000, serverTs: 1040 }))).toBe(1040) // 未來
    expect(c.inputTime(input({ timestamp: 0, serverTs: 5000 }))).toBe(5000) // 落後太多
    rt.destroy()
  })
})
