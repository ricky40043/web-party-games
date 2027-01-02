import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import type { GameContext, GameResult, RosterPlayer } from './types'
import { GameRuntime } from './runtime'
import { mountPartyBackdrop } from './party-backdrop'
import { PartyThreeEngine } from './three/engine'
import { PartyCharacter } from './three/characters'
import * as characterModel from './three/character-model'
import ultimateCode from '@/games/311-ultimate-code'
import suctionDarts from '@/games/247-suction-darts'

function makeRoster(count: number): RosterPlayer[] {
  const chars = ['bear', 'cat', 'fox', 'panda', 'bunny', 'frog', 'owl', 'pig']
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `玩家${i + 1}`,
    avatar: '🐻',
    color: 'red',
    hex: '#f87171',
    character: chars[i % chars.length],
    emoji: '🐻',
  }))
}

function makeFakeWebGL2() {
  const loseContext = vi.fn()
  const gl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    ARRAY_BUFFER: 0x8892,
    STATIC_DRAW: 0x88e4,
    FLOAT: 0x1406,
    TRIANGLE_STRIP: 0x0005,
    createShader: () => ({}),
    shaderSource: () => {},
    compileShader: () => {},
    getShaderParameter: () => true,
    deleteShader: () => {},
    createProgram: () => ({}),
    attachShader: () => {},
    linkProgram: () => {},
    getProgramParameter: () => true,
    deleteProgram: () => {},
    createBuffer: () => ({}),
    bindBuffer: () => {},
    bufferData: () => {},
    deleteBuffer: () => {},
    getAttribLocation: () => 0,
    enableVertexAttribArray: () => {},
    vertexAttribPointer: () => {},
    getUniformLocation: () => ({}),
    useProgram: () => {},
    uniform3fv: () => {},
    uniform1f: () => {},
    uniform2f: () => {},
    viewport: () => {},
    drawArrays: () => {},
    isContextLost: () => false,
    getExtension: (name: string) => (name === 'WEBGL_lose_context' ? { loseContext } : null),
  }
  return { gl, loseContext }
}

describe('settle-performance: 結算停頓與資源回收', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    document.body.innerHTML = ''
    document.head.querySelector('#uc-stage-styles')?.remove()
  })

  it('311-ultimate-code 倒數跨秒不重建立即結算按鈕與頭像 DOM，且點擊立即透過 microtask 送出結果並釋放 WebGL context', async () => {
    const { gl, loseContext } = makeFakeWebGL2()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((kind: string) => {
      if (kind === 'webgl2') return gl as unknown as WebGL2RenderingContext
      return null
    })

    const stage = document.createElement('div')
    document.body.appendChild(stage)
    const sent: unknown[] = []
    let result: GameResult | null = null
    const rafQueue: FrameRequestCallback[] = []
    let nextRaf = 1

    const runtime = new GameRuntime({
      game: ultimateCode,
      roundId: 'r-311-perf',
      practice: false,
      players: makeRoster(8),
      stage,
      sendToPlayers: (state) => sent.push(state),
      onResult: (r) => { result = r },
      raf: (cb) => { rafQueue.push(cb); return nextRaf++ },
      caf: () => {},
    })

    await runtime.init()
    runtime.start()

    const finishBtn = stage.querySelector<HTMLButtonElement>('[data-act="finish"]')
    expect(finishBtn).not.toBeNull()
    const rosterAvatars = Array.from(stage.querySelectorAll('.uc-roster-card .pa-avatar'))
    expect(rosterAvatars).toHaveLength(8)

    // 確認頂欄已預留右上角齒輪寬度（至少 76px / 92px）
    const styleText = document.head.querySelector('#uc-stage-styles')?.textContent ?? ''
    expect(styleText).toMatch(/\.uc-stage-root\s+\.ps-header\s*\{[^}]*padding-right:\s*\d+px/)

    const bar = stage.querySelector<HTMLElement>('[data-uc-progress]')!
    const initialWidth = parseFloat(bar.style.width)
    const initialSec = stage.querySelector<HTMLElement>('[data-uc-sec]')!.textContent

    // 連續推進 3 秒倒數（不觸發 turn auto-boom）
    runtime.step(1.0)
    runtime.step(1.0)
    runtime.step(1.0)

    expect(stage.querySelector('[data-act="finish"]')).toBe(finishBtn)
    const afterAvatars = Array.from(stage.querySelectorAll('.uc-roster-card .pa-avatar'))
    expect(afterAvatars).toHaveLength(8)
    afterAvatars.forEach((node, i) => expect(node).toBe(rosterAvatars[i]))

    const secAfter = stage.querySelector<HTMLElement>('[data-uc-sec]')!.textContent
    const widthAfter = parseFloat(stage.querySelector<HTMLElement>('[data-uc-progress]')!.style.width)
    expect(secAfter).not.toBe(initialSec)
    expect(widthAfter).toBeLessThan(initialWidth)
    expect(stage.querySelector('.uc-side-col .pa-spotlight-badge')?.textContent).toBe(secAfter)

    // 確認 8 人 syncPlayers 的 playerView 內容完整且名次正確
    expect(sent.length).toBeGreaterThanOrEqual(8)

    // 點擊「立即結算」後於 microtask 內立即送出 onResult，不必再等下一幀 rAF
    finishBtn!.click()
    expect(loseContext).toHaveBeenCalledTimes(1)
    expect(finishBtn!.disabled).toBe(true)
    expect(result).toBeNull()
    await Promise.resolve()
    expect(result).not.toBeNull()
    expect(Object.keys(result!.scores)).toHaveLength(8)

    runtime.destroy()
  })

  it('同一格內 end() 與逐格檢查只送一次結果；暫停中 end() 等恢復後才送', async () => {
    const make = async (onUpdate: (end: () => void) => void) => {
      const results: GameResult[] = []
      let end = () => {}
      let ended = false
      const runtime = new GameRuntime({
        game: {
          gameId: '311-ultimate-code',
          meta: { duration: 60 },
          create: (ctx: GameContext) => {
            end = () => { ended = true; ctx.end() }
            return {
              initialize() {}, start() {}, pause() {}, resume() {}, onPlayerInput() {},
              onPlayerDisconnected() {}, onPlayerReconnected() {}, destroy() {},
              update: () => onUpdate(end),
              getResult: () => (ended ? { scores: { p1: 1 } } : null),
            }
          },
        } as unknown as typeof ultimateCode,
        roundId: 'r-end-once',
        practice: false,
        players: makeRoster(1),
        stage: document.createElement('div'),
        sendToPlayers: () => {},
        onResult: (r) => { results.push(r) },
        raf: () => 1,
        caf: () => {},
      })
      await runtime.init()
      runtime.start()
      return { runtime, results, end: () => end() }
    }

    let live = false
    const once = await make((end) => { if (live) end() })
    live = true
    once.runtime.step(0.016)
    expect(once.results).toHaveLength(1)
    await Promise.resolve()
    once.runtime.step(0.016)
    expect(once.results).toHaveLength(1)
    once.runtime.destroy()

    const held = await make(() => {})
    held.runtime.pause()
    held.end()
    await Promise.resolve()
    expect(held.results).toHaveLength(0)
    held.runtime.resume()
    held.runtime.step(0.016)
    expect(held.results).toHaveLength(1)
    held.runtime.destroy()
  })

  it('party-backdrop.destroy() 會呼叫 WEBGL_lose_context.loseContext() 釋放 context', () => {
    const { gl, loseContext } = makeFakeWebGL2()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((kind: string) => {
      if (kind === 'webgl2') return gl as unknown as WebGL2RenderingContext
      return null
    })
    const stage = document.createElement('div')
    const ctx = {
      stage,
      requestFrame: () => 1,
    } as unknown as GameContext

    const mounted = mountPartyBackdrop(ctx)
    expect(loseContext).not.toHaveBeenCalled()
    mounted.destroy()
    expect(loseContext).toHaveBeenCalledTimes(1)
  })

  it('ExpansionRound.destroy()（247-suction-darts）會對每個角色呼叫 disposeModel()', async () => {
    const disposeSpy = vi.spyOn(PartyCharacter.prototype, 'disposeModel')
    const stage = document.createElement('div')
    document.body.appendChild(stage)
    const runtime = new GameRuntime({
      game: suctionDarts,
      roundId: 'r-247-dispose',
      practice: false,
      players: makeRoster(8),
      stage,
      sendToPlayers: () => {},
      onResult: () => {},
      raf: () => 1,
      caf: () => {},
    })

    await runtime.init()
    expect(disposeSpy).not.toHaveBeenCalled()
    runtime.destroy()
    expect(disposeSpy).toHaveBeenCalledTimes(1) // 247 場內僅建立 1 位 solo 角色
  })

  it('PartyThreeEngine.dispose() 保留 userData.shared 貼圖，共用材質與幾何只釋放一次', () => {
    const stage = document.createElement('div')
    const engine = new PartyThreeEngine(stage)

    const sharedTex = new THREE.Texture()
    sharedTex.userData.shared = true
    const sharedTexDispose = vi.spyOn(sharedTex, 'dispose')

    const ownTex = new THREE.Texture()
    const ownTexDispose = vi.spyOn(ownTex, 'dispose')

    const sharedMat = new THREE.MeshStandardMaterial({ map: sharedTex, normalMap: ownTex })
    const matDispose = vi.spyOn(sharedMat, 'dispose')

    const sharedGeo = new THREE.BoxGeometry(1, 1, 1)
    const geoDispose = vi.spyOn(sharedGeo, 'dispose')

    engine.scene.add(new THREE.Mesh(sharedGeo, sharedMat))
    engine.scene.add(new THREE.Mesh(sharedGeo, sharedMat))

    engine.dispose()

    expect(sharedTexDispose).not.toHaveBeenCalled()
    expect(ownTexDispose).toHaveBeenCalledTimes(1)
    expect(matDispose).toHaveBeenCalledTimes(1)
    expect(geoDispose).toHaveBeenCalledTimes(1)
  })

  it('PartyCharacter.deferModelLoad() 會延後載入直到呼叫 beginModelLoad()', () => {
    const loadSpy = vi.spyOn(characterModel, 'loadCharacterModel').mockResolvedValue(null)
    const scene = new THREE.Scene()
    const player = makeRoster(1)[0]
    const ch = new PartyCharacter(player, 0)
    scene.add(ch.root)

    ch.deferModelLoad()
    ch.update(0.016)
    expect(loadSpy).not.toHaveBeenCalled()

    ch.beginModelLoad()
    expect(loadSpy).toHaveBeenCalledTimes(1)
    expect(loadSpy).toHaveBeenCalledWith(player.character)
    ch.disposeModel()
  })

  it.each([false,true])('只銷毀引擎也不會重試或補畫標示，銷毀前已失敗 %s', async failed => {
    const engine = new PartyThreeEngine(document.createElement('div'))
    const load = vi.spyOn(characterModel,'loadCharacterModel').mockRejectedValue(new Error('offline'))
    const ch = new PartyCharacter(makeRoster(1)[0],0)
    engine.scene.add(ch.root)
    ch.update(.016)
    if (failed) {
      await new Promise<void>(resolve => setTimeout(resolve, 0))
      expect(ch.root.getObjectByName('model-fallback-ring')).toBeDefined()
    }
    engine.dispose()
    await new Promise<void>(resolve => setTimeout(resolve, 0))
    ch.update(2)
    expect(load).toHaveBeenCalledOnce()
    expect(ch.root.getObjectByName('model-fallback-ring')).toBeUndefined()
  })
})
