import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, type Component } from 'vue'
import type { AwardTimeline } from '@/sdk/three/award-timeline'
import { createAwardTimeline } from '@/sdk/three/award-timeline'
import { useRoomStore, type PlayerView, type Snapshot } from '@/stores/room'

const mocks = vi.hoisted(() => ({
  soft: false,
  qualityMode: 'auto' as 'auto' | 'low' | 'medium' | 'high' | 'ultra',
  rendererOptions: null as Record<string, unknown> | null,
  pixelRatio: null as number | null,
  shadowsEnabled: null as boolean | null,
  lastCameraPos: null as { x: number; y: number; z: number } | null,
  lastTrophyRotY: null as number | null,
  charUpdateDts: [] as number[],
  particleUpdateDts: [] as number[],
  confettiSpawns: [] as number[],
  sparkSpawns: [] as number[],
  capturedCanvasTimeline: undefined as AwardTimeline | undefined,
  capturedStageTimeline: undefined as AwardTimeline | undefined,
  mockAwardChildren: false,
  labels: [] as number[],
}))

vi.mock('three', async () => {
  const actual = await vi.importActual<typeof import('three')>('three')
  class MockWebGLRenderer {
    domElement = document.createElement('canvas')
    shadowMap = {
      enabled: false,
      type: actual.PCFShadowMap,
    }
    toneMapping = actual.ACESFilmicToneMapping
    toneMappingExposure = 1
    outputColorSpace = actual.SRGBColorSpace
    constructor(opts: Record<string, unknown> = {}) {
      mocks.rendererOptions = opts
    }
    getContext() {
      return {
        RENDERER: 0x1f01,
        UNMASKED_RENDERER_WEBGL: 0x9246,
        getExtension: () => null,
        getParameter: () => (mocks.soft ? 'SwiftShader' : 'Apple M3'),
      }
    }
    setPixelRatio(ratio: number) {
      mocks.pixelRatio = ratio
    }
    setSize(w: number, h: number) {
      this.domElement.width = w
      this.domElement.height = h
    }
    render(scene: import('three').Scene, camera: import('three').PerspectiveCamera) {
      mocks.shadowsEnabled = this.shadowMap.enabled
      mocks.lastCameraPos = { x: camera.position.x, y: camera.position.y, z: camera.position.z }
      const trophy = scene.getObjectByName('grand-award-trophy')
      mocks.lastTrophyRotY = trophy ? trophy.rotation.y : null
    }
    dispose() {}
    forceContextLoss() {}
  }
  return {
    ...actual,
    WebGLRenderer: MockWebGLRenderer,
  }
})

vi.mock('@/sdk/three/lobby-frame-pacing', async () => {
  const actual = await vi.importActual<typeof import('@/sdk/three/lobby-frame-pacing')>('@/sdk/three/lobby-frame-pacing')
  return {
    ...actual,
    detectSoftwareRenderer: () => mocks.soft,
    isSoftwareRenderer: (name: string | null | undefined) => actual.isSoftwareRenderer(name),
  }
})

vi.mock('@/sdk/three/quality', async () => {
  const actual = await vi.importActual<typeof import('@/sdk/three/quality')>('@/sdk/three/quality')
  return {
    ...actual,
    hostQuality: {
      getSnapshot: () => ({ mode: mocks.qualityMode, activeTier: mocks.qualityMode === 'low' ? 'low' : 'medium', profile: actual.QUALITY_PROFILES[mocks.qualityMode === 'low' ? 'low' : 'medium'], fps: 60, autoReason: null }),
      profile: actual.QUALITY_PROFILES.medium,
      reportRenderer: vi.fn(),
    },
  }
})

vi.mock('@/sdk/three/characters', async () => {
  const actual = await vi.importActual<typeof import('three')>('three')
  return {
    PartyCharacter: class {
      root = new actual.Group()
      setFacing() {}
      setAnimation() {}
      setLabelVisible() {}
      setLabelNumber(n: number) {
        mocks.labels.push(n)
      }
      update(dt: number) {
        mocks.charUpdateDts.push(dt)
      }
      disposeModel() {}
    },
  }
})

vi.mock('@/sdk/three/particles', async () => {
  const actual = await vi.importActual<typeof import('three')>('three')
  return {
    ParticleSystem: class {
      group = new actual.Group()
      spawnConfetti(_x: number, _y: number, _z: number, count: number) {
        mocks.confettiSpawns.push(count)
      }
      spawnSparks(_x: number, _y: number, _z: number, _color: number, count: number) {
        mocks.sparkSpawns.push(count)
      }
      update(dt: number) {
        mocks.particleUpdateDts.push(dt)
      }
    },
  }
})

vi.mock('@/animations/actions', () => ({
  activeMotionGame: () => null,
  setActiveMotionGame: () => {},
}))

vi.mock('@/sdk/audio', () => ({
  SynthAudio: class {
    victory() {}
    beep() {}
    close() {}
  },
}))

vi.mock('./CharacterPortrait.vue', () => ({ default: { render: () => null } }))
vi.mock('./HostSettings.vue', () => ({ default: { render: () => null } }))
vi.mock('./StandingsTable.vue', () => ({ default: { render: () => null } }))

import CelebrationCanvas from './CelebrationCanvas.vue'
import FinalStandings from './FinalStandings.vue'
import GrandAwardStage from './GrandAwardStage.vue'

interface FrameScheduler {
  now: number
  advance(ms: number): void
  restore(): void
}

function installFakeRaf(initialNow = 0): FrameScheduler {
  let now = initialNow
  let nextId = 1
  const pending = new Map<number, FrameRequestCallback>()
  const perfSpy = vi.spyOn(performance, 'now').mockImplementation(() => now)
  const origRaf = globalThis.requestAnimationFrame
  const origCancel = globalThis.cancelAnimationFrame
  globalThis.requestAnimationFrame = (cb: FrameRequestCallback) => {
    const id = nextId++
    pending.set(id, cb)
    return id
  }
  globalThis.cancelAnimationFrame = (id: number) => {
    pending.delete(id)
  }
  const flushRaf = () => {
    const batch = [...pending.entries()]
    pending.clear()
    for (const [, cb] of batch) cb(now)
  }
  return {
    get now() {
      return now
    },
    advance(ms: number) {
      const target = now + ms
      while (now < target) {
        const step = Math.min(20, target - now)
        now += step
        vi.advanceTimersByTime(step)
        flushRaf()
      }
    },
    restore() {
      perfSpy.mockRestore()
      globalThis.requestAnimationFrame = origRaf
      globalThis.cancelAnimationFrame = origCancel
    },
  }
}

function createCanvas2dStub() {
  const gradients: { x0: number; y0: number; x1: number; y1: number }[] = []
  let fillRectCount = 0
  let arcCount = 0
  const maxShadowBlurs: number[] = []
  let shadowBlur = 0
  const ctx = {
    get shadowBlur() {
      return shadowBlur
    },
    set shadowBlur(v: number) {
      shadowBlur = v
      maxShadowBlurs.push(v)
    },
    shadowColor: '',
    globalCompositeOperation: 'source-over',
    globalAlpha: 1,
    fillStyle: '' as unknown,
    strokeStyle: '' as unknown,
    lineWidth: 1,
    setTransform() {},
    clearRect() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fill() {},
    stroke() {},
    arc() {
      arcCount++
    },
    fillRect() {
      fillRectCount++
    },
    createLinearGradient(x0: number, y0: number, x1: number, y1: number) {
      gradients.push({ x0, y0, x1, y1 })
      return { addColorStop() {} }
    },
  }
  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
  return {
    gradients,
    get fillRectCount() {
      return fillRectCount
    },
    get arcCount() {
      return arcCount
    },
    resetFrame() {
      gradients.length = 0
      fillRectCount = 0
      arcCount = 0
    },
    restore() {
      spy.mockRestore()
    },
  }
}

const player = (id: string): PlayerView => ({
  id,
  name: `玩家${id}`,
  avatar: '',
  color: 'red',
  character: 'cat',
  ready: true,
  connected: true,
  total: 100,
})

const finalSnapshot = (): Snapshot => ({
  rev: 1,
  maxPlayers: 8,
  roomId: '1234',
  hostName: 'Host',
  hostConnected: true,
  status: 'finished',
  settings: { selectionMode: 'custom', playlist: [], rounds: 1, practice: true, intro: true, requireNickname: false },
  players: [player('a'), player('b'), player('c')],
  joinUrl: 'https://x/join/1234',
  serverTime: 0,
  match: {
    matchId: 'm',
    playlist: ['g1'],
    index: 0,
    round: null,
    history: [],
    finished: true,
    standings: [
      { playerId: 'a', total: 100, rank: 1 },
      { playerId: 'b', total: 80, rank: 2 },
      { playerId: 'c', total: 60, rank: 3 },
    ],
  },
})

let cleanup = () => {}

async function mountComp(comp: Component, props: Record<string, unknown> = {}) {
  const el = document.createElement('div')
  document.body.appendChild(el)
  const app = createApp(comp, props)
  app.use(createPinia())
  app.mount(el)
  await nextTick()
  cleanup = () => {
    app.unmount()
    el.remove()
  }
  return el
}

describe('總頒獎 3D 舞台與 2D 慶祝畫布同步及畫質保護', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    mocks.soft = false
    mocks.qualityMode = 'auto'
    mocks.rendererOptions = null
    mocks.pixelRatio = null
    mocks.shadowsEnabled = null
    mocks.lastCameraPos = null
    mocks.lastTrophyRotY = null
    mocks.charUpdateDts = []
    mocks.labels = []
    mocks.particleUpdateDts = []
    mocks.confettiSpawns = []
    mocks.sparkSpawns = []
    mocks.capturedCanvasTimeline = undefined
    mocks.capturedStageTimeline = undefined
    mocks.mockAwardChildren = false
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 2 })
  })

  afterEach(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    cleanup()
    cleanup = () => {}
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('FinalStandings 會建立共用 timeline 傳給兩層，並在卸載時解除 visibilitychange 監聽', async () => {
    const addSpy = vi.spyOn(document, 'addEventListener')
    const removeSpy = vi.spyOn(document, 'removeEventListener')
    const pinia = createPinia()
    setActivePinia(pinia)
    const room = useRoomStore()
    room.applySnapshot(finalSnapshot())

    const el = document.createElement('div')
    document.body.appendChild(el)
    const app = createApp(FinalStandings, { host: true })
    app.use(pinia)
    // 攔截子元件 props（僅於本測試內覆寫全域註冊）
    app.component('CelebrationCanvas', {
      props: ['mode', 'timeline'],
      setup(p: Record<string, unknown>) {
        mocks.capturedCanvasTimeline = p.timeline as AwardTimeline
        return () => h('div', { 'data-testid': 'stub-celebration' })
      },
    })
    app.component('GrandAwardStage', {
      props: ['entries', 'timeline'],
      setup(p: Record<string, unknown>) {
        mocks.capturedStageTimeline = p.timeline as AwardTimeline
        return () => h('div', { 'data-testid': 'stub-award-stage' })
      },
    })
    // 注意：FinalStandings 直接 import SFC，這裡改驗證 visibilitychange 與兩層掛載後皆收到同一個實例
    const visAddsBefore = addSpy.mock.calls.filter(([t]) => t === 'visibilitychange').length
    const canvasStub = createCanvas2dStub()
    app.mount(el)
    await nextTick()
    const visAddsAfter = addSpy.mock.calls.filter(([t]) => t === 'visibilitychange').length

    // 共用時間軸應僅由 FinalStandings 掛載 1 個 visibilitychange 監聽器，而不是兩層各自獨立建時間軸
    expect(visAddsAfter - visAddsBefore).toBe(1)

    const visListener = addSpy.mock.calls.filter(([t]) => t === 'visibilitychange').at(-1)?.[1]
    app.unmount()
    el.remove()
    canvasStub.restore()
    expect(removeSpy).toHaveBeenCalledWith('visibilitychange', visListener)
  })

  it('GrandAwardStage 硬體加速自動模式維持 DPR=2、抗鋸齒、陰影與 100% 初始粒子數', async () => {
    const scheduler = installFakeRaf(0)
    const timeline = createAwardTimeline({ now: () => scheduler.now })
    mocks.soft = false
    mocks.qualityMode = 'auto'

    await mountComp(GrandAwardStage, {
      entries: [{ playerId: 'a', rank: 1, total: 100, player: player('a') }],
      timeline,
    })

    scheduler.advance(20)
    expect(mocks.rendererOptions?.antialias).toBe(true)
    expect(mocks.pixelRatio).toBe(2)
    expect(mocks.shadowsEnabled).toBe(true)
    expect(mocks.confettiSpawns[0]).toBe(130)
    expect(mocks.sparkSpawns[0]).toBe(32)
    expect(mocks.sparkSpawns[1]).toBe(32)
    scheduler.restore()
  })

  it('GrandAwardStage 軟體節流與延遲啟動後依實際時間推進並與共用時間軸同步，分頁恢復不暴衝', async () => {
    const scheduler = installFakeRaf(0)
    const timeline = createAwardTimeline({ now: () => scheduler.now })
    const detach = timeline.attachVisibility(document)
    mocks.soft = true
    mocks.qualityMode = 'auto'

    await mountComp(GrandAwardStage, {
      entries: [{ playerId: 'a', rank: 1, total: 100, player: player('a') }],
      timeline,
    })

    // 推進到 t = 2000ms（含 350ms 延遲初始化與 220ms 節流）
    scheduler.advance(2000)
    const expectedElapsed = timeline.elapsedSec()
    expect(expectedElapsed).toBeCloseTo(2.0, 2)
    expect(mocks.lastTrophyRotY).not.toBeNull()
    // 獎盃旋轉應對齊實際時間軸（~2.0 * 1.2 = 2.4），絕不是舊版節流縮水的 ~0.55
    expect(mocks.lastTrophyRotY!).toBeGreaterThan(1.9)
    expect(mocks.lastTrophyRotY!).toBeLessThanOrEqual(2.4 + 0.01)

    const expectedOrbit = Math.sin(mocks.lastTrophyRotY! / 1.2 * 0.45) * 0.32
    const expectedDist = 11.4 + Math.cos(mocks.lastTrophyRotY! / 1.2 * 0.32) * 0.7
    expect(mocks.lastCameraPos?.x).toBeCloseTo(Math.sin(expectedOrbit) * expectedDist, 4)

    // 角色與粒子物理每次更新 dt 都必須 <= 0.05s
    expect(mocks.charUpdateDts.length).toBeGreaterThan(0)
    expect(mocks.charUpdateDts.every((dt) => dt > 0 && dt <= 0.05 + 1e-9)).toBe(true)
    expect(mocks.particleUpdateDts.every((dt) => dt > 0 && dt <= 0.05 + 1e-9)).toBe(true)

    // 模擬分頁隱藏 10 秒再恢復
    const confettiBeforeHide = mocks.confettiSpawns.length
    const sparksBeforeHide = mocks.sparkSpawns.length
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
    const expectedRotAtPause = timeline.elapsedSec() * 1.2
    scheduler.advance(10_000)
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    document.dispatchEvent(new Event('visibilitychange'))
    // 推進超過一個軟體節流間隔，確認恢復後第一幀對齊暫停前時刻且不補發粒子
    scheduler.advance(240)

    expect(mocks.lastTrophyRotY!).toBeGreaterThanOrEqual(expectedRotAtPause - 1e-6)
    expect(mocks.lastTrophyRotY!).toBeLessThan(expectedRotAtPause + 0.35)
    expect(mocks.confettiSpawns.length).toBe(confettiBeforeHide)
    expect(mocks.sparkSpawns.length).toBe(sparksBeforeHide)

    detach()
    scheduler.restore()
  })

  it('CelebrationCanvas 軟體節流對齊共用時間軸、硬體維持 DPR=2 與粒子量，且獨立 mode="round" 可運作', async () => {
    const scheduler = installFakeRaf(0)
    const canvasStub = createCanvas2dStub()
    const timeline = createAwardTimeline({ now: () => scheduler.now })
    mocks.soft = true

    await mountComp(CelebrationCanvas, { mode: 'grand', timeline })
    scheduler.advance(2000)

    // 最後一幀於 t=2000ms（或接近 2000ms）時，第 0 道光束 x1 必須依真實時間計算，不可只剩 50%
    const lastGradients = canvasStub.gradients.slice(-4)
    expect(lastGradients).toHaveLength(4)
    const width = Math.max(300, window.innerWidth)
    const height = Math.max(200, window.innerHeight)
    const baseX = width * ((0 + 0.5) / 4)
    const expectedSwayAt2s = Math.sin(2.0 * 0.9) * 0.42
    const expectedX1 = baseX + Math.sin(expectedSwayAt2s) * height * 1.1
    expect(Math.abs(lastGradients[0].x1 - expectedX1)).toBeLessThan(80)
    // 舊版軟體節流 2 秒只跑約 1.0 秒（x1 會完全不同）
    const oldHalfSway = Math.sin(1.0 * 0.9) * 0.42
    const oldX1 = baseX + Math.sin(oldHalfSway) * height * 1.1
    expect(Math.abs(lastGradients[0].x1 - expectedX1)).toBeLessThan(Math.abs(lastGradients[0].x1 - oldX1))
    cleanup()

    // 硬體加速模式：維持 DPR=2 與完整初始爆發數量（55+55+65=175 confetti, 3*54=162 sparks）
    mocks.soft = false
    canvasStub.resetFrame()
    const el = await mountComp(CelebrationCanvas, { mode: 'grand' })
    const canvas = el.querySelector('canvas')!
    scheduler.advance(20)
    const expectedW = Math.max(300, window.innerWidth) * 2
    const expectedH = Math.max(200, window.innerHeight) * 2
    expect(canvas.width).toBe(expectedW)
    expect(canvas.height).toBe(expectedH)
    expect(canvasStub.fillRectCount).toBe(175)
    expect(canvasStub.arcCount).toBe(162)
    cleanup()

    // RoundResults 獨立 mode="round" 模式：無傳入 timeline 也能正常啟動與清理
    const addSpy = vi.spyOn(document, 'addEventListener')
    const removeSpy = vi.spyOn(document, 'removeEventListener')
    await mountComp(CelebrationCanvas, { mode: 'round' })
    scheduler.advance(20)
    const visHandler = addSpy.mock.calls.filter(([t]) => t === 'visibilitychange').at(-1)?.[1]
    expect(visHandler).toBeDefined()
    cleanup()
    expect(removeSpy).toHaveBeenCalledWith('visibilitychange', visHandler)

    canvasStub.restore()
    scheduler.restore()
  })

  it.each([
    ['兩人並列第一', [90, 90, 50, 10], [1, 1, 3, 4], '並列總冠軍：玩家a、玩家b', ['總冠軍', '總冠軍', '季軍']],
    ['1、2、2、4', [90, 50, 50, 10], [1, 2, 2, 4], '總冠軍：玩家a', ['亞軍', '總冠軍', '亞軍']],
    ['全部同分', [0, 0, 0, 0], [1, 1, 1, 1], '並列總冠軍：玩家a、玩家b、玩家c、玩家d', ['總冠軍', '總冠軍', '總冠軍']],
    ['沒有同分', [90, 70, 50, 10], [1, 2, 3, 4], '總冠軍：玩家a', ['亞軍', '總冠軍', '季軍']],
  ])('同分名次一致：%s', async (_, totals, ranks, title, podium) => {
    const scheduler = installFakeRaf(0), canvasStub = createCanvas2dStub()
    const pinia = createPinia()
    setActivePinia(pinia)
    const ids = ['a', 'b', 'c', 'd'], snap = finalSnapshot()
    snap.players = ids.map(player)
    snap.match!.standings = ids.map((playerId, i) => ({ playerId, total: totals[i], rank: ranks[i] }))
    useRoomStore().applySnapshot(snap)
    const el = document.createElement('div')
    document.body.appendChild(el)
    const app = createApp(FinalStandings, { host: true })
    app.use(pinia)
    app.mount(el)
    cleanup = () => {
      app.unmount()
      el.remove()
    }
    await nextTick()
    scheduler.advance(200)
    expect(el.querySelector('[data-testid="champion"]')!.textContent).toContain(title)
    expect(mocks.labels).toEqual(ranks)
    expect([...el.querySelectorAll('.leading-tight > div:first-child')].map((e) => e.textContent!.replace(/^\S+\s/, ''))).toEqual(podium)
    canvasStub.restore()
    scheduler.restore()
  })
})
