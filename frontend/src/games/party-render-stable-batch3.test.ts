// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive } from 'vue'
import type { ControllerConfig, ControllerState, GameResult, RosterPlayer } from '@/sdk/types'
import { GameRuntime } from '@/sdk/runtime'
import game307 from './307-1a2b-arena'
import Arena1A2BPhone from './307-1a2b-arena/Arena1A2BPhone.vue'
import game308 from './308-party-bingo'
import game309 from './309-memory-flash'
import game310 from './310-trivia-king'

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

function hasTvLargeRuleWithoutPaddingRight(stage: HTMLElement, marker: string): boolean {
  const styles = Array.from(document.querySelectorAll('style'))
    .concat(Array.from(stage.querySelectorAll('style')))
  const matched = styles.find((s) => (s.textContent ?? '').includes(marker))
  const text = matched?.textContent ?? ''
  const idx = text.indexOf('min-width: 1180px')
  if (idx === -1) return false
  return !text.slice(idx).includes('padding-right')
}

describe('party-render-stable batch 3 (307, 308, 309, 310)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    document.body.innerHTML = ''
    document.head.querySelector('#ps-stage-styles')?.remove()
  })

  it('307 主畫面：倒數與猜測不重建操作按鈕與實況牆捲動容器；含電視放大規則', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((k: string) =>
      k === 'webgl2' ? (makeFakeWebGL2() as unknown as WebGL2RenderingContext) : null,
    )
    const players = makePlayers(4)
    const env = createMockRuntime(game307, players, { digits: 4, setupSeconds: 45 })
    await env.runtime.init()
    env.runtime.start()

    const fillBtn = env.stage.querySelector<HTMLButtonElement>('[data-testid="a1b-host-fill"]')!
    const startBtn = env.stage.querySelector<HTMLButtonElement>('[data-testid="a1b-host-start"]')!
    env.runtime.step(1.0)
    expect(env.stage.querySelector('[data-testid="a1b-host-fill"]')).toBe(fillBtn)
    expect(env.stage.querySelector('[data-testid="a1b-host-start"]')).toBe(startBtn)

    fillBtn.click()
    startBtn.click()

    const finishBtn = env.stage.querySelector<HTMLButtonElement>('[data-testid="a1b-host-finish"]')!
    const feedList = env.stage.querySelector<HTMLElement>('.a1b-feed-list')!
    feedList.scrollTop = 70
    env.runtime.step(1.0)
    env.sendInput('p1', 'guess', { code: '1234' })

    expect(env.stage.querySelector('[data-testid="a1b-host-finish"]')).toBe(finishBtn)
    expect(env.stage.querySelector('.a1b-feed-list')).toBe(feedList)
    expect(feedList.scrollTop).toBe(70)
    expect(hasTvLargeRuleWithoutPaddingRight(env.stage, '.a1b-stage-bg')).toBe(true)
    env.runtime.destroy()
  })

  it('307 手機頁：倒數與對手進度同步不清除數字草稿', async () => {
    const baseView = {
      phase: 'guessing',
      digits: 4,
      allowDuplicate: false,
      setupRemainingSec: 0,
      elapsedSec: 5,
      remainingSec: 55,
      hasSecret: true,
      mySecret: '5678',
      targetId: 'p2',
      targetName: '玩家2',
      targetHex: '#fb923c',
      targetReady: true,
      targetSecretReveal: null,
      attackerName: '玩家4',
      attackerHex: '#34d399',
      attackerGuessCount: 0,
      attackerBestText: '—',
      attackerSolved: false,
      guesses: [],
      bestText: '—',
      solved: false,
      finishTimeSec: null,
      score: 0,
      rank: 1,
      totalPlayers: 4,
      readyCount: 4,
      solvedCount: 0,
      lastError: null,
    }
    const mounted = mountPhone(Arena1A2BPhone, { type: 'multi-button', arena1a2bPad: true }, { arena1a2bView: baseView })
    await nextTick()
    mounted.container.querySelector<HTMLButtonElement>('[data-testid="a1b-key-1"]')?.click()
    mounted.container.querySelector<HTMLButtonElement>('[data-testid="a1b-key-2"]')?.click()
    await nextTick()
    expect(mounted.container.textContent).toContain('1')
    expect(mounted.container.textContent).toContain('2')

    mounted.state.data = { arena1a2bView: { ...baseView, remainingSec: 40, attackerGuessCount: 1 } }
    await nextTick()
    const slotText = Array.from(mounted.container.querySelectorAll('.grid.h-12.w-12')).map((n) => n.textContent?.trim()).join('')
    expect(slotText).toBe('12__')
    mounted.unmount()
  })

  it('308 主畫面：倒數不重建轉圈外環、球芯、按鈕與排行列表，開球後倒數不重播 pb-pop；含電視放大規則', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((k: string) =>
      k === 'webgl2' ? (makeFakeWebGL2() as unknown as WebGL2RenderingContext) : null,
    )
    const players = makePlayers(4)
    const env = createMockRuntime(game308, players, { boardSize: 5, targetLines: 3, callSeconds: 8 })
    await env.runtime.init()
    env.runtime.start()

    const ring = env.stage.querySelector<HTMLElement>('.pb-ball-ring')!
    const core = env.stage.querySelector<HTMLElement>('.pb-ball-core')!
    const callBtn = env.stage.querySelector<HTMLButtonElement>('[data-testid="bingo-host-call"]')!
    const finishBtn = env.stage.querySelector<HTMLButtonElement>('[data-act="finish"]')!
    const rankList = env.stage.querySelector<HTMLElement>('.pb-rank-list')!
    rankList.scrollTop = 60

    env.runtime.step(1.0)
    expect(env.stage.querySelector('.pb-ball-ring')).toBe(ring)
    expect(env.stage.querySelector('.pb-ball-core')).toBe(core)
    expect(env.stage.querySelector('[data-testid="bingo-host-call"]')).toBe(callBtn)
    expect(env.stage.querySelector('[data-act="finish"]')).toBe(finishBtn)
    expect(env.stage.querySelector('.pb-rank-list')).toBe(rankList)
    expect(rankList.scrollTop).toBe(60)

    callBtn.click()
    expect(env.stage.querySelector('.pb-ball-core')).toBe(core)
    expect(core.style.animation).toContain('pb-pop')
    core.style.animation = 'none'
    env.runtime.step(1.0)
    expect(env.stage.querySelector('.pb-ball-core')).toBe(core)
    expect(core.style.animation).not.toContain('pb-pop')
    expect(rankList.scrollTop).toBe(60)
    expect(hasTvLargeRuleWithoutPaddingRight(env.stage, '.pb-stage-bg')).toBe(true)
    env.runtime.destroy()
  })

  it('309 主畫面：觀察階段倒數不重建場景 SVG 與操作按鈕；含電視放大規則', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((k: string) =>
      k === 'webgl2' ? (makeFakeWebGL2() as unknown as WebGL2RenderingContext) : null,
    )
    const players = makePlayers(4)
    const env = createMockRuntime(game309, players, { rounds: 2, observeSeconds: 10, answerSeconds: 15 }, true)
    await env.runtime.init()
    env.runtime.start()

    const svg = env.stage.querySelector<SVGElement>('.mf-scene-inner svg')!
    const skipBtn = env.stage.querySelector<HTMLButtonElement>('[data-act="skip-observe"]')!
    expect(svg).not.toBeNull()
    expect(skipBtn).not.toBeNull()

    env.runtime.step(1.0)
    env.runtime.step(1.0)
    expect(env.stage.querySelector('.mf-scene-inner svg')).toBe(svg)
    expect(env.stage.querySelector('[data-act="skip-observe"]')).toBe(skipBtn)
    expect(hasTvLargeRuleWithoutPaddingRight(env.stage, '.mf-stage-bg')).toBe(true)
    env.runtime.destroy()
  })

  it('310 主畫面：答題與揭曉倒數不重建提早揭曉／下一題按鈕；含電視放大規則', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((k: string) =>
      k === 'webgl2' ? (makeFakeWebGL2() as unknown as WebGL2RenderingContext) : null,
    )
    const players = makePlayers(4)
    const env = createMockRuntime(game310, players, { questionCount: 5, answerSeconds: 15 })
    await env.runtime.init()
    env.runtime.start()

    const revealBtn = env.stage.querySelector<HTMLButtonElement>('[data-testid="tk-reveal"]')!
    env.runtime.step(1.0)
    env.sendInput('p1', 'answer', { optionIndex: 0 })
    env.runtime.step(1.0)
    expect(env.stage.querySelector('[data-testid="tk-reveal"]')).toBe(revealBtn)

    revealBtn.click()
    const nextBtn = env.stage.querySelector<HTMLButtonElement>('[data-testid="tk-next"]')!
    expect(nextBtn).not.toBeNull()
    env.runtime.step(1.0)
    expect(env.stage.querySelector('[data-testid="tk-next"]')).toBe(nextBtn)
    expect(hasTvLargeRuleWithoutPaddingRight(env.stage, '.tk-stage-bg')).toBe(true)
    env.runtime.destroy()
  })
})
