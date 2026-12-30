// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive } from 'vue'
import type { ControllerConfig, ControllerState, GameResult, RosterPlayer } from '@/sdk/types'
import { GameRuntime } from '@/sdk/runtime'
import game303 from './303-two-types-online'
import game304 from './304-who-is-spy'
import game305 from './305-draw-and-guess'
import DrawGuessPhone from './305-draw-and-guess/DrawGuessPhone.vue'
import game306 from './306-todays-beauty'

function makePlayers(count: number): RosterPlayer[] {
  const chars = ['bear', 'cat', 'fox', 'panda', 'bunny', 'frog', 'owl', 'pig']
  const colors = ['#38bdf8', '#fb923c', '#facc15', '#34d399', '#a78bfa', '#f472b6', '#2dd4bf', '#f87171']
  const emojis = ['🐻', '🐱', '🦊', '🐼', '🐰', '🐸', '🦉', '🐷']
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `測試玩家${i + 1}`,
    avatar: emojis[i % emojis.length],
    color: `c${i + 1}`,
    hex: colors[i % colors.length],
    character: chars[i % chars.length],
    emoji: emojis[i % emojis.length],
  }))
}

function makeFakeWebGL2() {
  return {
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
    getExtension: (name: string) => (name === 'WEBGL_lose_context' ? { loseContext: () => {} } : null),
  }
}

function createMockRuntime(game: any, players: RosterPlayer[], options: Record<string, number> = {}, practice = false) {
  const stage = document.createElement('div')
  document.body.appendChild(stage)
  const latestByPlayer = new Map<string, ControllerState>()
  let result: GameResult | null = null
  let sequenceNumber = 0

  const runtime = new GameRuntime({
    game,
    roundId: `r-${game.gameId}-stable`,
    practice,
    players,
    options,
    stage,
    sendToPlayers: (state, ids) => {
      const targets = ids ?? players.map((p) => p.id)
      for (const id of targets) {
        latestByPlayer.set(id, { ...(latestByPlayer.get(id) ?? {}), ...state })
      }
    },
    onResult: (r) => { result = r },
    raf: () => 1,
    caf: () => {},
  })

  return {
    stage,
    runtime,
    latestByPlayer,
    getResult: () => result,
    sendInput(playerId: string, inputType: string, inputData: Record<string, unknown> = {}) {
      const ts = Date.now()
      runtime.input({ playerId, gameId: game.gameId, roundId: runtime.roundId, sequenceNumber: ++sequenceNumber, continuous: false, inputType, inputData, timestamp: ts, serverTs: ts })
    },
  }
}

function mountPhone(comp: any, config: ControllerConfig, initialState: ControllerState) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const state = reactive({ data: initialState })
  const sender = {
    discrete: vi.fn(),
    continuous: vi.fn(),
    release: vi.fn(),
    setEnabled: vi.fn(),
  }
  const app = createApp({
    render: () => h(comp, { config, state: state.data, sender, disabled: false }),
  })
  app.mount(container)
  return {
    container,
    state,
    sender,
    unmount: () => {
      app.unmount()
      container.remove()
    },
  }
}

function hasTvLargeRuleWithoutPaddingRight(styleId: string): boolean {
  const text = document.head.querySelector(`#${styleId}`)?.textContent ?? ''
  const idx = text.indexOf('min-width: 1180px')
  if (idx === -1) return false
  return !text.slice(idx).includes('padding-right')
}

describe('party-render-stable batch 2 (303, 304, 305, 306)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    document.body.innerHTML = ''
    for (const id of ['wpg-303-two-types-css', 'wpg-304-spy-css', 'wpg-305-draw-guess-css', 'wpg-306-beauty-css', 'ps-stage-styles']) {
      document.head.querySelector(`#${id}`)?.remove()
    }
  })

  it('303 主畫面：倒數與玩家作答不重建提早揭曉按鈕', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((k: string) =>
      k === 'webgl2' ? (makeFakeWebGL2() as unknown as WebGL2RenderingContext) : null,
    )
    const players = makePlayers(4)
    const env = createMockRuntime(game303, players, { questionCount: 4, answerSeconds: 20 })
    await env.runtime.init()
    env.runtime.start()

    const revealBtn = env.stage.querySelector<HTMLButtonElement>('[data-act="reveal"]')!
    expect(revealBtn).not.toBeNull()

    env.runtime.step(1.0)
    env.sendInput('p1', 'choose', { choice: 'A' })
    env.runtime.step(1.0)

    expect(env.stage.querySelector('[data-act="reveal"]')).toBe(revealBtn)
    revealBtn.click()
    expect(env.stage.querySelector('[data-act="next"]')).not.toBeNull()
    env.runtime.destroy()
  })

  it('304 主畫面：倒數與玩家查看底牌不重建頂欄按鈕', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((k: string) =>
      k === 'webgl2' ? (makeFakeWebGL2() as unknown as WebGL2RenderingContext) : null,
    )
    const players = makePlayers(4)
    const env = createMockRuntime(game304, players)
    await env.runtime.init()
    env.runtime.start()

    const startSpeakBtn = env.stage.querySelector<HTMLButtonElement>('[data-act="start_speak"]')!
    const finishBtn = env.stage.querySelector<HTMLButtonElement>('[data-act="finish"]')!
    expect(startSpeakBtn).not.toBeNull()
    expect(finishBtn).not.toBeNull()

    env.runtime.step(1.0)
    env.sendInput('p1', 'ready')
    env.runtime.step(1.0)

    expect(env.stage.querySelector('[data-act="start_speak"]')).toBe(startSpeakBtn)
    expect(env.stage.querySelector('[data-act="finish"]')).toBe(finishBtn)
    env.runtime.destroy()
  })

  it('305 主畫面：倒數與猜題不重建畫布、判對鈕與猜題動態捲動容器；含電視放大規則', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((k: string) =>
      k === 'webgl2' ? (makeFakeWebGL2() as unknown as WebGL2RenderingContext) : null,
    )
    const players = makePlayers(4)
    const env = createMockRuntime(game305, players, { rounds: 4, turnSeconds: 60 })
    await env.runtime.init()
    env.runtime.start()

    const describerId = (env.latestByPlayer.get('p1')?.drawGuessView as any)?.describerId
    const drawers = players.filter((p) => p.id !== describerId)
    const canvas = env.stage.querySelector<HTMLCanvasElement>(`canvas[data-canvas-id="${drawers[0].id}"]`)!
    const awardBtn = env.stage.querySelector<HTMLButtonElement>(`[data-award="${drawers[0].id}"]`)!
    const feedEl = env.stage.querySelector<HTMLElement>('.dg-feed')!
    expect(canvas).not.toBeNull()
    expect(awardBtn).not.toBeNull()
    expect(feedEl).not.toBeNull()

    env.sendInput(drawers[0].id, 'guess', { text: '猜錯一' })
    env.sendInput(drawers[1].id, 'guess', { text: '猜錯二' })
    feedEl.scrollTop = 75

    env.runtime.step(1.0)
    env.sendInput(drawers[2].id, 'guess', { text: '猜錯三' })

    expect(env.stage.querySelector(`canvas[data-canvas-id="${drawers[0].id}"]`)).toBe(canvas)
    expect(env.stage.querySelector(`[data-award="${drawers[0].id}"]`)).toBe(awardBtn)
    expect(env.stage.querySelector('.dg-feed')).toBe(feedEl)
    expect(feedEl.scrollTop).toBe(75)
    expect(hasTvLargeRuleWithoutPaddingRight('wpg-305-draw-guess-css')).toBe(true)
    env.runtime.destroy()
  })

  it('305 手機頁：更新倒數與他人猜題時輸入框不失焦、草稿不消失', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((k: string) => {
      if (k === '2d') {
        return {
          setTransform: () => {},
          clearRect: () => {},
          fillRect: () => {},
          beginPath: () => {},
          moveTo: () => {},
          lineTo: () => {},
          stroke: () => {},
          arc: () => {},
          fill: () => {},
          save: () => {},
          restore: () => {},
        } as unknown as CanvasRenderingContext2D
      }
      return null
    })
    const baseView = {
      phase: 'drawing',
      seq: 1,
      turnNumber: 1,
      totalRounds: 4,
      teamMode: false,
      role: 'drawer',
      describerId: 'p1',
      describerName: '測試玩家1',
      remainingSec: 60,
      answer: null,
      answerSvg: null,
      correctIds: [],
      alreadyCorrect: false,
      score: 0,
      skips: 0,
      guesses: [],
      drawers: [],
    }
    const mounted = mountPhone(DrawGuessPhone, { type: 'touchpad', drawGuessPad: true }, { drawGuessView: baseView })
    await nextTick()
    const input = mounted.container.querySelector<HTMLInputElement>('[data-testid="dg-guess-input"]')!
    input.focus()
    input.value = '貓咪'
    input.dispatchEvent(new Event('input'))
    await nextTick()

    mounted.state.data = {
      drawGuessView: {
        ...baseView,
        remainingSec: 45,
        guesses: [{ id: 1, playerId: 'p3', name: '玩家3', text: '小狗', correct: false }],
      },
    }
    await nextTick()

    expect(mounted.container.querySelector('[data-testid="dg-guess-input"]')).toBe(input)
    expect(document.activeElement).toBe(input)
    expect(input.value).toBe('貓咪')
    mounted.unmount()
    vi.unstubAllGlobals()
  })

  it('306 主畫面：倒數不重建按鈕與照片 img；評選中離線重連不關掉 zoomOverlay 與重建確認鈕；含電視放大規則', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((k: string) =>
      k === 'webgl2' ? (makeFakeWebGL2() as unknown as WebGL2RenderingContext) : null,
    )
    const players = makePlayers(4)
    const env = createMockRuntime(game306, players, { questionCount: 3, captureSeconds: 45 })
    await env.runtime.init()
    env.runtime.start()

    const skipBtn = env.stage.querySelector<HTMLButtonElement>('[data-act="skip"]')!
    const judgeBtn = env.stage.querySelector<HTMLButtonElement>('[data-act="judge"]')!
    const qId = (env.latestByPlayer.get('p1')?.beautyView as any)?.questionId
    env.sendInput('p1', 'photo_submit', { questionId: qId, photoId: 'ph1', url: '/api/photos/test-p1.jpg' })

    const popupImg = env.stage.querySelector<HTMLImageElement>('img.bty-popup-img')!
    const thumbImg = env.stage.querySelector<HTMLImageElement>('img.bty-thumb-img')!
    expect(popupImg).not.toBeNull()
    expect(thumbImg).not.toBeNull()

    env.runtime.step(1.0)
    expect(env.stage.querySelector('[data-act="skip"]')).toBe(skipBtn)
    expect(env.stage.querySelector('[data-act="judge"]')).toBe(judgeBtn)
    expect(env.stage.querySelector('img.bty-popup-img')).toBe(popupImg)
    expect(env.stage.querySelector('img.bty-thumb-img')).toBe(thumbImg)

    // 進入評選階段並開啟放大檢視
    judgeBtn.click()
    const confirmBtn = env.stage.querySelector<HTMLButtonElement>('[data-act="confirm"]')!
    const zoomBtn = env.stage.querySelector<HTMLButtonElement>('[data-zoom]')!
    zoomBtn.click()
    const zoomOverlay = env.stage.querySelector<HTMLElement>('.bty-zoom-overlay')!
    expect(zoomOverlay).not.toBeNull()

    env.runtime.playerConnection('p2', false)
    env.runtime.playerConnection('p2', true)
    expect(env.stage.querySelector('[data-act="confirm"]')).toBe(confirmBtn)
    expect(env.stage.querySelector('.bty-zoom-overlay')).toBe(zoomOverlay)
    expect(hasTvLargeRuleWithoutPaddingRight('wpg-306-beauty-css')).toBe(true)
    env.runtime.destroy()
  })
})
