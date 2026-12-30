import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { useRoomStore, type PlayerView, type RoundView, type Snapshot } from '@/stores/room'
import type { ArtStyle } from '@/sdk/three/art-style'
import type { QualitySnapshot, QualityTier } from '@/sdk/three/quality'

const mocks = vi.hoisted(() => ({
  preloadCalls: [] as { gameId: string; signal?: AbortSignal; tier?: QualityTier }[],
  qualityTier: 'low' as QualityTier,
  qualityListeners: new Set<(snap: QualitySnapshot) => void>(),
  artStyle: 'detailed' as ArtStyle,
  artListeners: new Set<(snap: { globalStyle: ArtStyle; overrides: Record<string, ArtStyle> }) => void>(),
}))

vi.mock('@/sdk/three/preload', () => ({
  preloadGameAssets: (gameId: string, opts?: { signal?: AbortSignal; tier?: QualityTier }) => {
    mocks.preloadCalls.push({ gameId, signal: opts?.signal, tier: opts?.tier })
    return Promise.resolve()
  },
}))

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

const roundOf = (gameId: string, phase: RoundView['phase'] = 'instructions', roundId = 'r1'): RoundView => ({
  roundId,
  gameId,
  index: 0,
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
    mocks.qualityTier = 'low'
    mocks.qualityListeners.clear()
    mocks.artStyle = 'detailed'
    mocks.artListeners.clear()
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

  it('僅在說明階段啟動預載；離開說明或於倒數／進行中升畫質不補抓，說明內換款／切畫質／風格／卸載皆取消舊預載', async () => {
    const room = await mountStage(roundOf('085-two-axis-taxi', 'instructions', 'r1'))

    expect(mocks.preloadCalls).toHaveLength(1)
    const call1 = mocks.preloadCalls[0]
    expect(call1.gameId).toBe('085-two-axis-taxi')
    expect(call1.tier).toBe('low')
    expect(call1.signal).toBeInstanceOf(AbortSignal)
    expect(call1.signal!.aborted).toBe(false)

    // 快速換款：085 的 signal 必須立即中止，090 拿到新的 signal
    room.applySnapshot(makeSnap(roundOf('090-turntable', 'instructions', 'r2')))
    await nextTick()
    expect(call1.signal!.aborted).toBe(true)
    expect(mocks.preloadCalls).toHaveLength(2)
    const call2 = mocks.preloadCalls[1]
    expect(call2.gameId).toBe('090-turntable')
    expect(call2.tier).toBe('low')
    expect(call2.signal!.aborted).toBe(false)

    // 離開說明階段進入倒數／進行中：立即中止預載，避免與正式載入搶頻寬
    room.applySnapshot(makeSnap(roundOf('090-turntable', 'countdown', 'r2')))
    await nextTick()
    expect(call2.signal!.aborted).toBe(true)
    expect(mocks.preloadCalls).toHaveLength(2)

    room.applySnapshot(makeSnap(roundOf('090-turntable', 'playing', 'r2')))
    await nextTick()
    expect(mocks.preloadCalls).toHaveLength(2)

    // 倒數／進行中自動畫質從 low 升到 medium 或切換風格：不可啟動補抓
    hostQuality.setMode('medium')
    await nextTick()
    expect(mocks.preloadCalls).toHaveLength(2)
    hostArtStyle.setGlobalStyle('classic')
    await nextTick()
    expect(mocks.preloadCalls).toHaveLength(2)
    hostArtStyle.setGlobalStyle('detailed')
    await nextTick()
    expect(mocks.preloadCalls).toHaveLength(2)

    // 進入下一回合說明階段才以最新畫質 medium 啟動預載
    room.applySnapshot(makeSnap(roundOf('090-turntable', 'instructions', 'r3')))
    await nextTick()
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

    // 切回 detailed 並離開回合：應中止進行中預載
    hostArtStyle.setGlobalStyle('detailed')
    await nextTick()
    expect(mocks.preloadCalls).toHaveLength(5)
    const call5 = mocks.preloadCalls[4]
    expect(call5.signal!.aborted).toBe(false)
    room.applySnapshot(makeSnap(null))
    await nextTick()
    expect(call5.signal!.aborted).toBe(true)

    // 重新進入說明回合再卸載元件：應中止進行中預載
    room.applySnapshot(makeSnap(roundOf('085-two-axis-taxi', 'instructions', 'r4')))
    await nextTick()
    expect(mocks.preloadCalls).toHaveLength(6)
    const call6 = mocks.preloadCalls[5]
    expect(call6.signal!.aborted).toBe(false)
    cleanup()
    cleanup = () => {}
    expect(call6.signal!.aborted).toBe(true)
  })
})
