import { registerPrewarm } from './three/prewarm'
import { describe, expect, it, vi } from 'vitest'
import { GameRuntime } from './runtime'
import { RhythmMusic } from './rhythm-music'
import { serverClock } from './clock'
import { rhythmPosition } from './rhythm-clock'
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

function makeRuntime(def: ResolvedGame, onResult = vi.fn(), timeScale = 1) {
  const frames = new Map<number, FrameRequestCallback>()
  let id = 0
  const stage = document.createElement('div')
  const sendToPlayers = vi.fn()
  const rt = new GameRuntime({
    game: def,
    roundId: 'round-1',
    practice: false,
    timeScale,
    players: [{ id: 'p1', name: 'A', avatar: '', color: 'red', hex: '#f00', character: 'cat', emoji: '🐱' }],
    stage,
    sendToPlayers,
    onResult,
    raf: (cb) => {
      frames.set(++id, cb)
      return id
    },
    caf: (i) => void frames.delete(i),
  })
  return { rt, frames, stage, onResult, sendToPlayers }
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
  it.each(['018', '019', '020', '033', '034', '035', '036', '250', '251', '265'])(
    'calibrates %s even without music and never extends the deadline on reconnect or last-second input',
    async id => {
      const { def, calls } = fakeGame(() => ({}))
      def.gameId = id + '-test'
      const loader = vi.spyOn(RhythmMusic, 'load').mockResolvedValue(undefined)
      const { rt, sendToPlayers } = makeRuntime(def)
      vi.useFakeTimers()
      try {
        await rt.init()
        rt.start()
        const cal = sendToPlayers.mock.lastCall![0].rhythmCalibrate
        expect(cal.endsServerMs - cal.originServerMs).toBe(10_000)
        await vi.advanceTimersByTimeAsync(9900)
        expect(calls).not.toContain('start')
        rt.playerConnection('p1', false)
        rt.playerConnection('p1', true)
        expect(sendToPlayers.mock.lastCall![0].rhythmCalibrate).toEqual(cal)
        rt.input(input({ gameId: def.gameId, inputType: 'rhythm-cal-progress', inputData: { taps: 3, offsetMs: 60 } }))
        await vi.advanceTimersByTimeAsync(100)
        expect(calls.filter(call => call === 'start')).toHaveLength(1)
        expect(sendToPlayers.mock.lastCall![0].rhythmClock.offsetMs).toBe(60)
      } finally {
        rt.destroy()
        loader.mockRestore()
        vi.useRealTimers()
      }
    },
  )

  it('projects the same rhythm time on the phone through scaling, a pause and reconnect', async () => {
    const wall = vi.spyOn(serverClock, 'now').mockReturnValue(100_000)
    const mono = vi.spyOn(performance, 'now').mockReturnValue(0)
    const { def, ctx } = fakeGame(c => ({
      start: () => c.sendToPlayers({
        phoneVisual: { kind: 'rhythm', originMs: c.now(), lanes: 1, notes: [{ t: 800, lane: 0 }] },
        feedback: { seq: 1, text: '舊判定', color: '#ffffff' },
      }),
    }))
    def.gameId = '018-beat-drummer'
    const { rt, frames, sendToPlayers } = makeRuntime(def, vi.fn(), 2)
    try {
      await rt.init()
      rt.start()
      expect(sendToPlayers.mock.lastCall![0].rhythmCalibrate.endsServerMs).toBe(110_000)
      frames.values().next().value?.(10_000)
      await new Promise(r => setTimeout(r, 0))
      const start = sendToPlayers.mock.lastCall![0].rhythmClock
      expect(rhythmPosition(start, 101_600)).toBe(800)
      mono.mockReturnValue(1200)
      wall.mockReturnValue(101_200)
      rt.pause()
      const paused = sendToPlayers.mock.lastCall![0].rhythmClock
      expect(rhythmPosition(paused, 104_200)).toBe(600)
      mono.mockReturnValue(4200)
      wall.mockReturnValue(104_200)
      rt.resume()
      const resumed = sendToPlayers.mock.lastCall![0].rhythmClock
      expect(rhythmPosition(resumed, 104_600)).toBe(800)
      mono.mockReturnValue(4700)
      wall.mockReturnValue(104_700)
      const tapped = ctx().inputTime(input({ timestamp: 104_600, serverTs: 104_680 }))
      expect(tapped).toBe(100_800)
      rt.playerConnection('p1', false)
      rt.playerConnection('p1', true)
      expect(sendToPlayers.mock.calls.at(-2)?.[0]).toMatchObject({ phoneVisual: { kind: 'rhythm' } })
      expect(sendToPlayers.mock.calls.at(-2)?.[0]).not.toHaveProperty('feedback')
      expect(sendToPlayers.mock.lastCall?.[0].rhythmClock.songMs).toBe(850)
    } finally {
      rt.destroy()
      wall.mockRestore()
      mono.mockRestore()
    }
  })

  it('手機接回時補送目前完整狀態，舊連線還沒斷就換新連線也一樣，但不重播判定特效', async () => {
    const { def, ctx } = fakeGame(() => ({}))
    const { rt, sendToPlayers } = makeRuntime(def)
    await rt.init()
    rt.start()
    ctx().sendToPlayers({ prompt: '你是鬼', locked: true })
    ctx().sendToPlayers({ locked: false, feedback: { seq: 1, text: '好', color: '#fff' } }, ['p1'])
    const full = [{ prompt: '你是鬼', locked: false }, ['p1']]
    sendToPlayers.mockClear()
    rt.playerConnection('p1', true) // 伺服器只通知接回，沒有先通知斷線
    expect(sendToPlayers.mock.calls).toEqual([full])
    sendToPlayers.mockClear()
    rt.playerConnection('p1', false)
    rt.playerConnection('p1', true)
    expect(sendToPlayers.mock.calls).toEqual([full])
    sendToPlayers.mockClear()
    rt.resyncPhones() // 主畫面自己斷線後接回
    expect(sendToPlayers.mock.calls).toEqual([full])
    rt.playerConnection('stranger', true)
    expect(sendToPlayers).toHaveBeenCalledTimes(1)
    rt.destroy()
  })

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

describe('GameRuntime 時間倍率', () => {
  it.each([.5, 1, 2])('倍率 %s：同一遊戲邏輯 5 秒、實際 5×倍率秒，暫停不前進', async scale => {
    const fired: number[] = []
    const updates: number[] = []
    const { def, ctx } = fakeGame(c => ({
      start: () => void c.after(5, () => fired.push(c.gameTime())),
      update: dt => updates.push(dt),
    }))
    const { rt } = makeRuntime(def, vi.fn(), scale)
    await rt.init()
    rt.start()
    expect(ctx().duration).toBe(5)
    expect(ctx().timeScale).toBe(scale)
    rt.step(4 * scale)
    expect(ctx().gameTime()).toBeCloseTo(4)
    expect(fired).toHaveLength(0)
    rt.pause()
    rt.step(99)
    expect(ctx().gameTime()).toBeCloseTo(4)
    rt.resume()
    rt.step(scale)
    expect(fired).toEqual([5])
    expect(updates.slice(-2)).toEqual([4, 1])
    rt.destroy()
  })
})

describe('silent intro input protection',()=>{
 it.each([['A03',1.9758],['A05',.5338]])('blocks %s inputs sent before the first playable beat, not by arrival time',async(_id,firstBeat)=>{
   let position=0, wall=1_000_000
   const music={
    firstPlayableBeat:firstBeat,position:()=>position,
    unlock:async()=>true,start:vi.fn(),close:vi.fn(),
   } as unknown as RhythmMusic
   const loader=vi.spyOn(RhythmMusic,'load').mockResolvedValue(music)
   const serverNow=vi.spyOn(serverClock,'now').mockImplementation(()=>wall)
   const {def,calls}=fakeGame(()=>({}))
   const {rt}=makeRuntime(def)
   try{
    await rt.init()
    rt.start()
    await Promise.resolve()
    const elapsed=Math.round(firstBeat*1000)
    position=(elapsed+40)/1000
    wall+=elapsed+40
    rt.input(input({timestamp:wall-100,serverTs:wall}))
    expect(calls).not.toContain('input')
    rt.input(input({timestamp:wall-40,serverTs:wall}))
    expect(calls.filter(c=>c==='input')).toHaveLength(1)
   }finally{
    rt.destroy()
    loader.mockRestore()
    serverNow.mockRestore()
   }
 })
})


describe('prewarm', () => {
  it('runs every frame of the countdown and stops the moment it ends', async () => {
    const passes = vi.fn(() => [])
    const release = registerPrewarm({ renderer: {} as never, passes })
    const { def } = fakeGame(() => ({}))
    const { rt, frames } = makeRuntime(def)
    try {
      await rt.init()
      expect(frames.size).toBe(1)
      const [[id, tick]] = [...frames]
      frames.delete(id); tick(16)
      expect(passes).toHaveBeenCalledTimes(1)
      expect(frames.size).toBe(1)
      const waiting = [...frames.keys()][0]
      rt.start()
      expect(frames.has(waiting)).toBe(false)
    } finally {
      release(); rt.destroy()
    }
  })
})

describe('low frame rate clock', () => {
  it('counts the full elapsed interval without a huge visual step', async () => {
    const updates: number[] = []
    const { def, ctx } = fakeGame(() => ({ update: dt => updates.push(dt) }))
    const { rt, frames } = makeRuntime(def, vi.fn(), .5)
    const frame = (t: number) => {
      const entry = [...frames.entries()][0]
      if (!entry) throw Error('missing frame')
      frames.delete(entry[0]); entry[1](t)
    }
    try {
      await rt.init(); rt.start(); frame(1000); frame(4000)
      expect(ctx().gameTime()).toBeCloseTo(6)
      expect(updates[updates.length - 1]).toBeCloseTo(.2)
      rt.pause(); frame(8000); rt.resume(); frame(9000); frame(9500)
      expect(ctx().gameTime()).toBeCloseTo(7)
    } finally { rt.destroy() }
  })
})
