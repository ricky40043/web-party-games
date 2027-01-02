// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive } from 'vue'
import type { ControllerConfig, ControllerState, GameResult, RosterPlayer } from '@/sdk/types'
import { GameRuntime } from '@/sdk/runtime'
import game311 from './311-ultimate-code'
import UltimateCodePhone from './311-ultimate-code/UltimateCodePhone.vue'
import game312 from './312-battle-2048'
import game313 from './313-qa-duel'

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

function createMockRuntime(game: any, players: RosterPlayer[], options: Record<string, number> = {}) {
  const stage = document.createElement('div')
  document.body.appendChild(stage)
  const latestByPlayer = new Map<string, ControllerState>()
  let result: GameResult | null = null
  let sequenceNumber = 0

  const runtime = new GameRuntime({
    game,
    roundId: `r-${game.gameId}-stable`,
    practice: false,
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

describe('party-render-stable batch 4 (311, 312, 313)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    document.body.innerHTML = ''
    for (const id of ['uc-stage-styles', 'b2048-stage-styles', 'qa-duel-stage-styles', 'ps-stage-styles']) {
      document.head.querySelector(`#${id}`)?.remove()
    }
  })

  it('311 主畫面：猜測後立即結算按鈕不重建，歷史列表保留 scrollTop', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((k: string) =>
      k === 'webgl2' ? (makeFakeWebGL2() as unknown as WebGL2RenderingContext) : null,
    )
    const players = makePlayers(4)
    const env = createMockRuntime(game311, players, { maxRange: 100, rounds: 3, turnSeconds: 15 })
    await env.runtime.init()
    env.runtime.start()

    const finishBtn = env.stage.querySelector<HTMLButtonElement>('[data-act="finish"]')!
    const historyList = env.stage.querySelector<HTMLElement>('.uc-history-list')!
    expect(finishBtn).not.toBeNull()
    expect(historyList).not.toBeNull()

    const cur1 = players.find((p) => (env.latestByPlayer.get(p.id)?.ultimateCodeView as any)?.isMyTurn)!
    const v1 = env.latestByPlayer.get(cur1.id)?.ultimateCodeView as any
    env.sendInput(cur1.id, 'guess', { value: v1.min + 1 })
    historyList.scrollTop = 50

    const cur2 = players.find((p) => (env.latestByPlayer.get(p.id)?.ultimateCodeView as any)?.isMyTurn)
    if (cur2) {
      const v2 = env.latestByPlayer.get(cur2.id)?.ultimateCodeView as any
      env.sendInput(cur2.id, 'guess', { value: v2.max - 1 })
    }

    expect(env.stage.querySelector('[data-act="finish"]')).toBe(finishBtn)
    expect(env.stage.querySelector('.uc-history-list')).toBe(historyList)
    expect(historyList.scrollTop).toBe(50)
    env.runtime.destroy()
  })

  it('311 手機頁：倒數更新不清除數字鍵盤草稿', async () => {
    const baseView = {
      phase: 'guessing',
      round: 1,
      totalRounds: 3,
      min: 1,
      max: 100,
      initialMax: 100,
      availableCount: 98,
      tension: 0.1,
      onlyOneLeft: false,
      currentPlayerId: 'p1',
      currentPlayerName: '測試玩家1',
      currentPlayerHex: '#38bdf8',
      currentPlayerEmoji: '🐻',
      isMyTurn: true,
      remainingSec: 15,
      turnSeconds: 15,
      myScore: 0,
      myHits: 0,
      lastGuess: null,
      boom: null,
      standings: [],
      lastError: null,
    }
    const mounted = mountPhone(UltimateCodePhone, { type: 'multi-button', ultimateCodePad: true }, { ultimateCodeView: baseView })
    await nextTick()
    mounted.container.querySelector<HTMLButtonElement>('[data-testid="uc-key-4"]')?.click()
    await nextTick()
    expect(mounted.container.querySelector('[data-testid="uc-display"]')?.textContent?.trim()).toBe('4')

    mounted.state.data = { ultimateCodeView: { ...baseView, remainingSec: 9 } }
    await nextTick()
    expect(mounted.container.querySelector('[data-testid="uc-display"]')?.textContent?.trim()).toBe('4')

    // 真的縮圈（min 變更）時應正確清空草稿
    mounted.state.data = { ultimateCodeView: { ...baseView, min: 10, remainingSec: 8 } }
    await nextTick()
    expect(mounted.container.querySelector('[data-testid="uc-display"]')?.textContent?.trim()).toBe('?')
    mounted.unmount()
  })

  it('312 主畫面：單人移動不重建未移動玩家卡片與頭像 DOM，含電視放大規則', async () => {
    let fakeNow = Date.now()
    vi.spyOn(Date, 'now').mockImplementation(() => fakeNow)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((k: string) =>
      k === 'webgl2' ? (makeFakeWebGL2() as unknown as WebGL2RenderingContext) : null,
    )
    const players = makePlayers(4)
    const env = createMockRuntime(game312, players, { durationSec: 120, targetTile: 2048 })
    await env.runtime.init()
    env.runtime.start()

    const cardsBefore = Array.from(env.stage.querySelectorAll<HTMLElement>('.b2048-card'))
    expect(cardsBefore.length).toBe(4)
    const avatarsBefore = cardsBefore.map((c) => c.querySelector('.pa-avatar'))

    env.sendInput('p1', 'move', { dir: 'left' })
    env.sendInput('p1', 'move', { dir: 'down' })
    env.sendInput('p1', 'move', { dir: 'right' })
    env.sendInput('p1', 'move', { dir: 'up' })
    fakeNow += 120
    env.runtime.step(0.1)

    const cardsAfter = Array.from(env.stage.querySelectorAll<HTMLElement>('.b2048-card'))
    expect(cardsAfter.length).toBe(4)
    for (let i = 1; i < 4; i++) {
      expect(cardsAfter[i]).toBe(cardsBefore[i])
      expect(cardsAfter[i].querySelector('.pa-avatar')).toBe(avatarsBefore[i])
    }
    expect(hasTvLargeRuleWithoutPaddingRight('b2048-stage-styles')).toBe(true)
    env.runtime.destroy()
  })

  it('313 主畫面：答題與揭曉倒數不重建按鈕節點，含電視放大規則', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((k: string) =>
      k === 'webgl2' ? (makeFakeWebGL2() as unknown as WebGL2RenderingContext) : null,
    )
    const players = makePlayers(4)
    const env = createMockRuntime(game313, players, { questionCount: 5, answerSeconds: 15, teamMode: 0 })
    await env.runtime.init()
    env.runtime.start()

    const revealBtn = env.stage.querySelector<HTMLButtonElement>('[data-act="reveal"]')!
    expect(revealBtn).not.toBeNull()
    env.runtime.step(1.0)
    env.sendInput('p1', 'answer', { choiceIndex: 0 })
    env.runtime.step(1.0)
    expect(env.stage.querySelector('[data-act="reveal"]')).toBe(revealBtn)

    revealBtn.click()
    const nextBtn = env.stage.querySelector<HTMLButtonElement>('[data-act="next"]')!
    expect(nextBtn).not.toBeNull()
    env.runtime.step(1.0)
    expect(env.stage.querySelector('[data-act="next"]')).toBe(nextBtn)
    expect(hasTvLargeRuleWithoutPaddingRight('qa-duel-stage-styles')).toBe(true)
    env.runtime.destroy()
  })
})
