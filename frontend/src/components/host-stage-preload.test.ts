import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { useRoomStore, type PlayerView, type RoundView, type Snapshot } from '@/stores/room'
import type { ArtStyle } from '@/sdk/three/art-style'
import type { PreloadOptions } from '@/sdk/three/preload'
import type { QualitySnapshot, QualityTier } from '@/sdk/three/quality'

const mocks = vi.hoisted(() => ({
  preloadCalls: [] as { gameId: string; signal?: AbortSignal; stopDispatchSignal?: AbortSignal; tier?: QualityTier }[],
  preloadImpl: null as ((gameId: string, opts?: PreloadOptions) => Promise<void>) | null,
  qualityTier: 'low' as QualityTier,
  qualityListeners: new Set<(snap: QualitySnapshot) => void>(),
  artStyle: 'detailed' as ArtStyle,
  artListeners: new Set<(snap: { globalStyle: ArtStyle; overrides: Record<string, ArtStyle> }) => void>(),
}))

vi.mock('@/sdk/three/preload', async () => {
  const actual = await vi.importActual<typeof import('@/sdk/three/preload')>('@/sdk/three/preload')
  return {
    ...actual,
    preloadGameAssets: (gameId: string, opts?: PreloadOptions) => {
      mocks.preloadCalls.push({
        gameId,
        signal: opts?.signal,
        stopDispatchSignal: opts?.stopDispatchSignal,
        tier: opts?.tier,
      })
      if (mocks.preloadImpl) return mocks.preloadImpl(gameId, opts)
      return Promise.resolve()
    },
  }
})

vi.mock('@/sdk/three/quality', async () => {
  const actual = await vi.importActual<typeof import('@/sdk/three/quality')>('@/sdk/three/quality')
  const makeSnap = () => ({
    mode: mocks.qualityTier as 'auto' | QualityTier,
    activeTier: mocks.qualityTier,
    profile: actual.QUALITY_PROFILES[mocks.qualityTier],
    fps: 60,
    autoReason: null,
  })
  return {
    ...actual,
    hostQuality: {
      getSnapshot: makeSnap,
      get profile() {
        return actual.QUALITY_PROFILES[mocks.qualityTier]
      },
      subscribe(fn: (s: QualitySnapshot) => void) {
        mocks.qualityListeners.add(fn)
        return () => mocks.qualityListeners.delete(fn)
      },
      setMode(tier: QualityTier) {
        mocks.qualityTier = tier
        mocks.qualityListeners.forEach((fn) => fn(makeSnap()))
      },
      reportLoadDuration: vi.fn(),
      reportRenderer: vi.fn(),
    },
  }
})

vi.mock('@/sdk/three/art-style', async () => {
  const actual = await vi.importActual<typeof import('@/sdk/three/art-style')>('@/sdk/three/art-style')
  const makeSnap = () => ({
    globalStyle: mocks.artStyle,
    overrides: {},
  })
  return {
    ...actual,
    hostArtStyle: {
      getSnapshot: makeSnap,
      resolvePreference: () => mocks.artStyle,
      resolveEffective: () => mocks.artStyle,
      setGlobalStyle(style: ArtStyle) {
        mocks.artStyle = style
        mocks.artListeners.forEach((fn) => fn(makeSnap()))
      },
      setGameOverride(_id: string, style: ArtStyle) {
        mocks.artStyle = style
        mocks.artListeners.forEach((fn) => fn(makeSnap()))
      },
      subscribe(fn: (s: ReturnType<typeof makeSnap>) => void) {
        mocks.artListeners.add(fn)
        return () => mocks.artListeners.delete(fn)
      },
    },
  }
})

vi.mock('@/stores/socket', () => ({
  useSocketStore: () => ({
    isConnected: true,
    send: vi.fn(),
    sendOrWarn: vi.fn(),
    setInputHandler: vi.fn(),
    setLiveRoundProvider: vi.fn(),
    leaveRoom: vi.fn(),
  }),
}))

vi.mock('@/games/registry', () => ({
  gameName: (id: string) => id,
  loadGame: async (gameId: string) => ({ gameId, controller: { type: 'single-button' }, instructions: [] }),
}))

vi.mock('@/sdk/runtime', () => ({
  GameRuntime: class {
    isStarted = false
    roundId: string
    ctx = { audio: { countdown() {}, go() {} } }
    constructor(opts: { roundId: string }) {
      this.roundId = opts.roundId
    }
    async init() {}
    start() {
      this.isStarted = true
    }
    pause() {}
    resume() {}
    input() {}
    playerConnection() {}
    destroy() {}
  },
}))

vi.mock('./ConfirmDialog.vue', () => ({ default: { render: () => null } }))
vi.mock('./HostSettings.vue', () => ({ default: { render: () => null } }))
vi.mock('./InstructionsPanel.vue', () => ({ default: { render: () => null } }))
vi.mock('./LatencyPanel.vue', () => ({ default: { render: () => null } }))
vi.mock('./RoundResults.vue', () => ({ default: { render: () => null } }))
vi.mock('./StandingsTable.vue', () => ({ default: { render: () => null } }))

import HostStage from './HostStage.vue'
import { hostQuality } from '@/sdk/three/quality'
import { hostArtStyle } from '@/sdk/three/art-style'
import { preloadUrls, resetPreloadCacheForTest } from '@/sdk/three/preload'

const player = (id: string): PlayerView => ({
  id,
  name: `玩家${id}`,
  avatar: '',
  color: 'red',
  character: 'cat',
  ready: true,
  connected: true,
  total: 0,
})

let rev = 0
const makeSnap = (round: RoundView | null): Snapshot => ({
  rev: ++rev,
  maxPlayers: 8,
  roomId: '1234',
  hostName: 'Host',
  hostConnected: true,
  status: round ? 'playing' : 'lobby',
  settings: { selectionMode: 'custom', playlist: [], rounds: 3, practice: true, intro: true, requireNickname: false },
  players: [player('a')],
  joinUrl: 'https://x/join/1234',
  serverTime: 0,
  match: { matchId: 'm', playlist: [], index: 0, round, history: [], finished: false, standings: [] },
})

const roundOf = (gameId: string, phase: RoundView['phase'] = 'instructions', roundId = 'r1', index = 0): RoundView => ({
  roundId,
  gameId,
  index,
  total: 3,
  practice: false,
  phase,
  roster: ['a'],
  duration: 30,
  practiceRun: 0,
})

describe('HostStage 預載生命週期與畫質切換', () => {
  let cleanup = () => {}

  beforeEach(() => {
    mocks.preloadCalls = []
    mocks.preloadImpl = null
    mocks.qualityTier = 'low'
    mocks.qualityListeners.clear()
    mocks.artStyle = 'detailed'
    mocks.artListeners.clear()
    resetPreloadCacheForTest()
  })

  afterEach(() => {
    cleanup()
    cleanup = () => {}
  })

  async function mountStage(initialRound: RoundView | null) {
    const pinia = createPinia()
    setActivePinia(pinia)
    const room = useRoomStore()
    room.reset()
    room.applySnapshot(makeSnap(initialRound))
    const el = document.createElement('div')
    document.body.appendChild(el)
    const app = createApp(HostStage)
    app.use(pinia)
    app.mount(el)
    await nextTick()
    cleanup = () => {
      app.unmount()
      el.remove()
    }
    return room
  }

  it('同回合進倒數改為停止派發並保留傳輸中請求；倒數／進行中不補抓，換款／說明內切畫質／風格／卸載皆會硬中止', async () => {
    const room = await mountStage(roundOf('085-two-axis-taxi', 'instructions', '', 0))

    expect(mocks.preloadCalls).toHaveLength(1)
    const call1 = mocks.preloadCalls[0]
    expect(call1.gameId).toBe('085-two-axis-taxi')
    expect(call1.tier).toBe('low')
    expect(call1.signal).toBeInstanceOf(AbortSignal)
    expect(call1.signal!.aborted).toBe(false)

    // 快速換款：085 的 signal 必須立即中止，090 拿到新的 signal（模擬真實後端 instructions 時 roundId 為空）
    room.applySnapshot(makeSnap(roundOf('090-turntable', 'instructions', '', 1)))
    await nextTick()
    expect(call1.signal!.aborted).toBe(true)
    expect(mocks.preloadCalls).toHaveLength(2)
    const call2 = mocks.preloadCalls[1]
    expect(call2.gameId).toBe('090-turntable')
    expect(call2.tier).toBe('low')
    expect(call2.signal!.aborted).toBe(false)
    expect(call2.stopDispatchSignal).toBeInstanceOf(AbortSignal)
    expect(call2.stopDispatchSignal!.aborted).toBe(false)

    // 同一回合從 instructions 進入 countdown（後端在此時才分配 roundId）：不 abort 傳輸中請求，僅停止派發佇列
    room.applySnapshot(makeSnap(roundOf('090-turntable', 'countdown', 'r2', 1)))
    await nextTick()
    expect(call2.signal!.aborted).toBe(false)
    expect(call2.stopDispatchSignal!.aborted).toBe(true)
    expect(mocks.preloadCalls).toHaveLength(2)

    room.applySnapshot(makeSnap(roundOf('090-turntable', 'playing', 'r2', 1)))
    await nextTick()
    expect(call2.signal!.aborted).toBe(false)
    expect(mocks.preloadCalls).toHaveLength(2)

    // 倒數／進行中自動畫質從 low 升到 medium 或切換風格：不補抓，也不誤中止同回合傳輸中請求
    hostQuality.setMode('medium')
    await nextTick()
    expect(mocks.preloadCalls).toHaveLength(2)
    hostArtStyle.setGlobalStyle('classic')
    await nextTick()
    expect(mocks.preloadCalls).toHaveLength(2)
    hostArtStyle.setGlobalStyle('detailed')
    await nextTick()
    expect(mocks.preloadCalls).toHaveLength(2)

    // 進入下一回合說明階段：硬中止上一回合仍掛著的預載並以最新畫質 medium 啟動新預載
    room.applySnapshot(makeSnap(roundOf('090-turntable', 'instructions', '', 2)))
    await nextTick()
    expect(call2.signal!.aborted).toBe(true)
    expect(mocks.preloadCalls).toHaveLength(3)
    const call3 = mocks.preloadCalls[2]
    expect(call3.gameId).toBe('090-turntable')
    expect(call3.tier).toBe('medium')
    expect(call3.signal!.aborted).toBe(false)

    // 說明階段切換畫質 medium -> low：中止舊 signal 並以 low 啟動新預載
    hostQuality.setMode('low')
    await nextTick()
    expect(call3.signal!.aborted).toBe(true)
    expect(mocks.preloadCalls).toHaveLength(4)
    const call4 = mocks.preloadCalls[3]
    expect(call4.tier).toBe('low')
    expect(call4.signal!.aborted).toBe(false)

    // 說明階段切換美術風格 detailed -> classic：中止舊 signal 且不啟動新預載
    hostArtStyle.setGlobalStyle('classic')
    await nextTick()
    expect(call4.signal!.aborted).toBe(true)
    expect(mocks.preloadCalls).toHaveLength(4)

    // 切回 detailed 並離開回合：應硬中止進行中預載
    hostArtStyle.setGlobalStyle('detailed')
    await nextTick()
    expect(mocks.preloadCalls).toHaveLength(5)
    const call5 = mocks.preloadCalls[4]
    expect(call5.signal!.aborted).toBe(false)
    room.applySnapshot(makeSnap(null))
    await nextTick()
    expect(call5.signal!.aborted).toBe(true)

    // countdown 中直接換款：應硬中止仍在傳輸中的舊請求
    room.applySnapshot(makeSnap(roundOf('090-turntable', 'instructions', '', 3)))
    await nextTick()
    const call6 = mocks.preloadCalls[5]
    room.applySnapshot(makeSnap(roundOf('090-turntable', 'countdown', 'r4', 3)))
    await nextTick()
    expect(call6.signal!.aborted).toBe(false)
    expect(call6.stopDispatchSignal!.aborted).toBe(true)
    room.applySnapshot(makeSnap(roundOf('085-two-axis-taxi', 'countdown', 'r5', 4)))
    await nextTick()
    expect(call6.signal!.aborted).toBe(true)

    // countdown 仍有傳輸中請求時卸載元件：必須硬中止
    room.applySnapshot(makeSnap(roundOf('085-two-axis-taxi', 'instructions', '', 5)))
    await nextTick()
    const call7 = mocks.preloadCalls[6]
    room.applySnapshot(makeSnap(roundOf('085-two-axis-taxi', 'countdown', 'r6', 5)))
    await nextTick()
    expect(call7.signal!.aborted).toBe(false)
    expect(call7.stopDispatchSignal!.aborted).toBe(true)
    cleanup()
    cleanup = () => {}
    expect(call7.signal!.aborted).toBe(true)
  })

  it('真實預載搭配 HostStage：進 countdown 後傳輸中 3 檔完成且佇列不再派發，另一回合 countdown 換款會硬中止', async () => {
    const actual = await vi.importActual<typeof import('@/sdk/three/preload')>('@/sdk/three/preload')
    mocks.qualityTier = 'medium'
    const started: { url: string; signal?: AbortSignal; resolve: () => void; reject: (err: unknown) => void }[] = []
    const get = vi.fn((url: string, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
      started.push({ url, signal, resolve, reject })
    }))
    mocks.preloadImpl = (gameId, opts) => actual.preloadGameAssets(gameId, { ...opts, get })

    const room = await mountStage(roundOf('090-turntable', 'instructions', '', 0))
    expect(started).toHaveLength(3)

    // 進同回合 countdown：傳輸中 3 檔保持未中止，全部可順利完成；佇列第 4 檔起不再派發
    room.applySnapshot(makeSnap(roundOf('090-turntable', 'countdown', 'r1', 0)))
    await nextTick()
    expect(started.every((item) => item.signal?.aborted === false)).toBe(true)
    started.forEach((item) => item.resolve())
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(get).toHaveBeenCalledTimes(3)

    // 再次進入說明後進 countdown 並立刻換款：傳輸中請求必須被硬中止
    const startedRound2: { url: string; signal?: AbortSignal; reject: (err: unknown) => void }[] = []
    const get2 = vi.fn((url: string, signal?: AbortSignal) => new Promise<void>((_resolve, reject) => {
      startedRound2.push({ url, signal, reject })
    }))
    mocks.preloadImpl = (gameId, opts) => actual.preloadGameAssets(gameId, { ...opts, get: get2 })

    room.applySnapshot(makeSnap(roundOf('090-turntable', 'instructions', '', 1)))
    await nextTick()
    const remainingUrls = preloadUrls('090-turntable', 'medium').filter((u) => !started.map((s) => s.url).includes(u))
    expect(startedRound2.length).toBe(Math.min(3, remainingUrls.length))

    room.applySnapshot(makeSnap(roundOf('090-turntable', 'countdown', 'r2', 1)))
    await nextTick()
    expect(startedRound2.every((item) => item.signal?.aborted === false)).toBe(true)

    room.applySnapshot(makeSnap(roundOf('085-two-axis-taxi', 'countdown', 'r3', 2)))
    await nextTick()
    expect(startedRound2.every((item) => item.signal?.aborted === true)).toBe(true)
    startedRound2.forEach((item) => item.reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))
  })
})
