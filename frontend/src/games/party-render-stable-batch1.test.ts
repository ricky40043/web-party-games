// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive } from 'vue'
import type { ControllerConfig, ControllerState, GameResult, RosterPlayer } from '@/sdk/types'
import { GameRuntime } from '@/sdk/runtime'
import game314 from './314-time-bomb-topic'
import TimeBombPhone from './314-time-bomb-topic/TimeBombPhone.vue'
import game315 from './315-rhythm-word-chain'
import RhythmChainPhone from './315-rhythm-word-chain/RhythmChainPhone.vue'
import game316 from './316-bopomofo-blitz'
import BopomofoPhone from './316-bopomofo-blitz/BopomofoPhone.vue'
import { REVEAL_HOLD_SEC } from './316-bopomofo-blitz/logic'
import game317 from './317-word-chain-arena'
import WordChainPhone from './317-word-chain-arena/WordChainPhone.vue'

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
    getExtension: (name: string) => (name === 'WEBGL_lose_context' ? { loseContext: () => {} } : null),
  }
  return gl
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
        const prev = latestByPlayer.get(id) ?? {}
        latestByPlayer.set(id, { ...prev, ...state })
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
    render: () => h(comp, {
      config,
      state: state.data,
      sender,
      disabled: false,
    }),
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
  const after = text.slice(idx)
  return !after.includes('padding-right')
}

describe('party-render-stable batch 1 (316, 314, 315, 317)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    document.body.innerHTML = ''
    for (const id of ['bp-stage-styles', 'tb-stage-styles', 'rc-stage-styles', 'wc-stage-styles', 'ps-stage-styles']) {
      document.head.querySelector(`#${id}`)?.remove()
    }
  })

  it('316 主畫面：同題內注音牌不重建且不重播 bp-tile-in；審核按鈕節點穩定、防判錯人、保留捲動；換題才重播；含電視放大規則', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((k: string) =>
      k === 'webgl2' ? (makeFakeWebGL2() as unknown as WebGL2RenderingContext) : null,
    )
    const players = makePlayers(4)
    const env = createMockRuntime(game316, players, { inputMode: 1, letterCount: 2, roundSeconds: 20, rounds: 5 })
    await env.runtime.init()
    env.runtime.start()

    const initialTiles = Array.from(env.stage.querySelectorAll<HTMLElement>('.bp-tile'))
    expect(initialTiles.length).toBe(2)
    expect(initialTiles[0].style.animation).toContain('bp-tile-in')
    initialTiles.forEach((t) => { t.style.animation = 'none' })
    const nextBtn = env.stage.querySelector<HTMLButtonElement>('[data-testid="bp-host-next"]')!
    const finishBtn = env.stage.querySelector<HTMLButtonElement>('[data-testid="bp-host-finish"]')!
    const standingList = env.stage.querySelector<HTMLElement>('.bp-standing-list')!
    expect(nextBtn).not.toBeNull()
    expect(finishBtn).not.toBeNull()
    expect(standingList).not.toBeNull()

    // 4 人依序送出非參考詞答案
    const words = ['龘龘', '龜龜', '鱻鱻', '麤麤']
    let passBtnRef: HTMLButtonElement | null = null
    let rejectBtnRef: HTMLButtonElement | null = null
    players.forEach((p, i) => {
      env.sendInput(p.id, 'answer', { text: words[i] })
      const curTiles = Array.from(env.stage.querySelectorAll<HTMLElement>('.bp-tile'))
      expect(curTiles.length).toBe(2)
      curTiles.forEach((tile, idx) => {
        expect(tile).toBe(initialTiles[idx])
        expect(tile.style.animation).not.toContain('bp-tile-in')
      })
      const curPass = env.stage.querySelector<HTMLButtonElement>('[data-testid="bp-judge-pass"]')!
      const curReject = env.stage.querySelector<HTMLButtonElement>('[data-testid="bp-judge-reject"]')!
      if (i === 0) {
        passBtnRef = curPass
        rejectBtnRef = curReject
      } else {
        expect(curPass).toBe(passBtnRef)
        expect(curReject).toBe(rejectBtnRef)
      }
    })

    const passBtn = passBtnRef!
    const rejectBtn = rejectBtnRef!
    expect(passBtn).not.toBeNull()
    expect(rejectBtn).not.toBeNull()
    const firstEntryId = passBtn.dataset.entry!

    standingList.scrollTop = 90
    expect(standingList.scrollTop).toBe(90)

    // 連續按不通過（第 1 位、第 2 位）
    rejectBtn.click()
    env.runtime.step(0.35)
    expect(env.stage.querySelector('[data-testid="bp-judge-pass"]')).toBe(passBtn)
    expect(env.stage.querySelector('[data-testid="bp-judge-reject"]')).toBe(rejectBtn)
    expect(env.stage.querySelector<HTMLElement>('.bp-standing-list')).toBe(standingList)
    expect(standingList.scrollTop).toBe(90)

    const secondEntryId = passBtn.dataset.entry!
    expect(secondEntryId).not.toBe(firstEntryId)
    rejectBtn.click()
    env.runtime.step(0.35)

    expect(env.stage.querySelector('[data-testid="bp-judge-pass"]')).toBe(passBtn)
    expect(env.stage.querySelector('[data-testid="bp-judge-reject"]')).toBe(rejectBtn)
    expect(env.stage.querySelector('[data-testid="bp-host-next"]')).toBe(nextBtn)
    expect(env.stage.querySelector('[data-testid="bp-host-finish"]')).toBe(finishBtn)
    expect(standingList.scrollTop).toBe(90)
    const curTilesAfterReject = Array.from(env.stage.querySelectorAll<HTMLElement>('.bp-tile'))
    curTilesAfterReject.forEach((tile, idx) => expect(tile).toBe(initialTiles[idx]))

    // 將舊 entryId 寫回 dataset.entry：點擊應被擋下，不可誤判第 3 位
    const thirdEntryId = passBtn.dataset.entry!
    const thirdPlayerId = passBtn.dataset.playerId
    expect(thirdPlayerId).toBe('p3')
    passBtn.dataset.entry = firstEntryId
    passBtn.click()
    expect(env.stage.querySelector('[data-testid="bp-judge-pass"]')).toBe(passBtn)
    expect((env.latestByPlayer.get('p3')?.bopomofoView as any)?.myScore ?? 0).toBe(0)

    // 還原正確 entryId 但故意竄改 playerId：點擊也必須被擋下
    passBtn.dataset.entry = thirdEntryId
    passBtn.dataset.playerId = 'p1'
    passBtn.click()
    expect((env.latestByPlayer.get('p3')?.bopomofoView as any)?.myScore ?? 0).toBe(0)
    passBtn.dataset.playerId = thirdPlayerId!

    // 正常點擊通過：只有第 3 位得分 +100，其餘 0
    env.runtime.step(0.35)
    passBtn.click()
    expect((env.latestByPlayer.get('p1')?.bopomofoView as any)?.myScore).toBe(0)
    expect((env.latestByPlayer.get('p2')?.bopomofoView as any)?.myScore).toBe(0)
    expect((env.latestByPlayer.get('p3')?.bopomofoView as any)?.myScore).toBe(100)
    expect((env.latestByPlayer.get('p4')?.bopomofoView as any)?.myScore).toBe(0)

    // 推進揭曉結束換到第 2 題：注音牌應重建並重播 bp-tile-in
    env.runtime.step(REVEAL_HOLD_SEC + 0.1)
    const round2Tiles = Array.from(env.stage.querySelectorAll<HTMLElement>('.bp-tile'))
    expect(round2Tiles.length).toBe(2)
    expect(round2Tiles[0]).not.toBe(initialTiles[0])
    expect(round2Tiles[0].style.animation).toContain('bp-tile-in')

    // 確認電視距離放大樣式已加入且未動到 padding-right
    expect(hasTvLargeRuleWithoutPaddingRight('bp-stage-styles')).toBe(true)

    env.runtime.destroy()
  })

  it('316 手機頁：更新倒數與他人詞牆時輸入框不失焦、不重建、草稿不消失', async () => {
    const baseView = {
      phase: 'playing',
      inputMode: 1,
      isSolo: false,
      round: 1,
      totalRounds: 5,
      letterCount: 2,
      roundSeconds: 15,
      remainingSec: 15,
      symbols: ['ㄆ', 'ㄍ'],
      initials: 'ㄆㄍ',
      hasBuzzed: false,
      myBuzzOrder: null,
      activeBuzzerId: null,
      activeBuzzerName: '',
      activeBuzzerEmoji: '',
      buzzCount: 0,
      myScore: 0,
      myCorrect: 0,
      myRank: 1,
      lastError: '',
      lastNotice: '',
      recentWords: [],
      myPending: null,
      reveal: null,
      lastSummary: null,
      standings: [],
    }
    const mounted = mountPhone(BopomofoPhone, { type: 'multi-button', bopomofoPad: true }, { bopomofoView: baseView })
    await nextTick()
    const input = mounted.container.querySelector<HTMLInputElement>('[data-testid="bp-text-input"]')!
    expect(input).not.toBeNull()
    input.focus()
    input.value = '皮'
    input.dispatchEvent(new Event('input'))
    await nextTick()

    mounted.state.data = {
      bopomofoView: {
        ...baseView,
        remainingSec: 11,
        recentWords: [{ id: 1, text: '蘋果', playerName: '玩家2', emoji: '🐱', status: 'pending' }],
      },
    }
    await nextTick()

    expect(mounted.container.querySelector('[data-testid="bp-text-input"]')).toBe(input)
    expect(document.activeElement).toBe(input)
    expect(input.value).toBe('皮')
    mounted.unmount()
  })

  it('314 主畫面：打字與口頭模式下按鈕、炸彈容器與舊詞條不重建且保留捲動，含電視放大規則', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((k: string) =>
      k === 'webgl2' ? (makeFakeWebGL2() as unknown as WebGL2RenderingContext) : null,
    )
    const players = makePlayers(4)
    const typingEnv = createMockRuntime(game314, players, { inputMode: 1, rounds: 3 })
    await typingEnv.runtime.init()
    typingEnv.runtime.start()

    const finishBtn = typingEnv.stage.querySelector<HTMLButtonElement>('[data-act="finish"]')!
    const bombBox = typingEnv.stage.querySelector<HTMLElement>('.tb-bomb-box')!
    const wallList = typingEnv.stage.querySelector<HTMLElement>('.tb-wall-list')!
    expect(finishBtn).not.toBeNull()
    expect(bombBox).not.toBeNull()
    expect(wallList).not.toBeNull()

    const holder1 = players.find((p) => (typingEnv.latestByPlayer.get(p.id)?.timeBombView as any)?.isHolder)!
    typingEnv.sendInput(holder1.id, 'answer', { text: '蘋果' })
    const firstTag = wallList.querySelector<HTMLElement>('[data-tb-answer-id]') ?? (wallList.firstElementChild as HTMLElement)
    expect(firstTag).not.toBeNull()
    firstTag.style.animation = 'none'
    wallList.scrollTop = 80

    const holder2 = players.find((p) => (typingEnv.latestByPlayer.get(p.id)?.timeBombView as any)?.isHolder)!
    typingEnv.sendInput(holder2.id, 'answer', { text: '香蕉' })

    expect(typingEnv.stage.querySelector('[data-act="finish"]')).toBe(finishBtn)
    expect(typingEnv.stage.querySelector('.tb-bomb-box')).toBe(bombBox)
    expect(typingEnv.stage.querySelector('.tb-wall-list')).toBe(wallList)
    expect(wallList.contains(firstTag)).toBe(true)
    expect(firstTag.style.animation).not.toContain('tb-tag-pop')
    expect(wallList.scrollTop).toBe(80)
    expect(hasTvLargeRuleWithoutPaddingRight('tb-stage-styles')).toBe(true)
    typingEnv.runtime.destroy()

    // 口頭模式：交棒後 host-pass / finish 按鈕節點不重建且可持續點擊
    const oralEnv = createMockRuntime(game314, players, { inputMode: 0, rounds: 3 })
    await oralEnv.runtime.init()
    oralEnv.runtime.start()
    const oralPassBtn = oralEnv.stage.querySelector<HTMLButtonElement>('[data-act="host-pass"]')!
    const oralFinishBtn = oralEnv.stage.querySelector<HTMLButtonElement>('[data-act="finish"]')!
    oralPassBtn.click()
    expect(oralEnv.stage.querySelector('[data-act="host-pass"]')).toBe(oralPassBtn)
    expect(oralEnv.stage.querySelector('[data-act="finish"]')).toBe(oralFinishBtn)
    oralFinishBtn.click()
    await Promise.resolve()
    expect(oralEnv.getResult()).not.toBeNull()
    oralEnv.runtime.destroy()
  })

  it('314 手機頁：同一持彈者熱度變化時輸入框不失焦、文字不消失', async () => {
    const baseView = {
      phase: 'playing',
      inputMode: 1,
      theme: 2,
      round: 1,
      totalRounds: 3,
      topic: { pack: '日常', icon: '🍎', text: '水果' },
      heat: 'calm',
      holderId: 'p1',
      holderName: '測試玩家1',
      holderEmoji: '🐻',
      holderHex: '#38bdf8',
      isHolder: true,
      passCount: 0,
      recentAnswers: [],
      myScore: 0,
      myBooms: 0,
      myPasses: 0,
      lastError: '',
      boom: null,
      standings: [],
    }
    const mounted = mountPhone(TimeBombPhone, { type: 'single-button', timeBombPad: true }, { timeBombView: baseView })
    await nextTick()
    const input = mounted.container.querySelector<HTMLInputElement>('[data-testid="tb-text-input"]')!
    input.focus()
    input.value = '蘋果'
    input.dispatchEvent(new Event('input'))
    await nextTick()

    mounted.state.data = { timeBombView: { ...baseView, heat: 'warm' } }
    await nextTick()
    mounted.state.data = { timeBombView: { ...baseView, heat: 'hot' } }
    await nextTick()

    expect(mounted.container.querySelector('[data-testid="tb-text-input"]')).toBe(input)
    expect(document.activeElement).toBe(input)
    expect(input.value).toBe('蘋果')
    mounted.unmount()
  })

  it('315 主畫面：推進節拍與送詞不重建操作按鈕、節拍外環與舊詞條，保留捲動，含電視放大規則', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((k: string) =>
      k === 'webgl2' ? (makeFakeWebGL2() as unknown as WebGL2RenderingContext) : null,
    )
    const players = makePlayers(4)
    const env = createMockRuntime(game315, players, { inputMode: 1, bpm: 120, answerBeats: 4 })
    await env.runtime.init()
    env.runtime.start()

    const btnPass = env.stage.querySelector<HTMLButtonElement>('[data-testid="rc-host-pass"]')!
    const btnSkip = env.stage.querySelector<HTMLButtonElement>('[data-testid="rc-host-skip"]')!
    const btnMiss = env.stage.querySelector<HTMLButtonElement>('[data-testid="rc-host-miss"]')!
    const btnFinish = env.stage.querySelector<HTMLButtonElement>('[data-testid="rc-host-finish"]')!
    const ringOuter = env.stage.querySelector<HTMLElement>('.rc-ring-outer')!
    const wallList = env.stage.querySelector<HTMLElement>('.rc-wall-list')!
    const standingList = env.stage.querySelector<HTMLElement>('.rc-standing-list')!
    expect(ringOuter).not.toBeNull()

    const active1 = players.find((p) => (env.latestByPlayer.get(p.id)?.rhythmChainView as any)?.isMyTurn)!
    env.sendInput(active1.id, 'answer', { text: '西瓜' })
    const oldWord = wallList.firstElementChild as HTMLElement
    expect(oldWord).not.toBeNull()
    oldWord.style.animation = 'none'
    wallList.scrollTop = 70
    standingList.scrollTop = 60

    // 推進 2 拍
    env.runtime.step(0.55)
    env.runtime.step(0.55)
    const active2 = players.find((p) => (env.latestByPlayer.get(p.id)?.rhythmChainView as any)?.isMyTurn)!
    env.sendInput(active2.id, 'answer', { text: '葡萄' })

    expect(env.stage.querySelector('[data-testid="rc-host-pass"]')).toBe(btnPass)
    expect(env.stage.querySelector('[data-testid="rc-host-skip"]')).toBe(btnSkip)
    expect(env.stage.querySelector('[data-testid="rc-host-miss"]')).toBe(btnMiss)
    expect(env.stage.querySelector('[data-testid="rc-host-finish"]')).toBe(btnFinish)
    expect(env.stage.querySelector('.rc-ring-outer')).toBe(ringOuter)
    expect(env.stage.querySelector('.rc-wall-list')).toBe(wallList)
    expect(env.stage.querySelector('.rc-standing-list')).toBe(standingList)
    expect(wallList.contains(oldWord)).toBe(true)
    expect(oldWord.style.animation).not.toContain('rc-pill-in')
    expect(wallList.scrollTop).toBe(70)
    expect(standingList.scrollTop).toBe(60)
    expect(hasTvLargeRuleWithoutPaddingRight('rc-stage-styles')).toBe(true)

    // 還有人少一次：先補齊，同一顆按鈕改成立即結束
    btnFinish.click()
    expect(btnFinish.textContent).toContain('立即結束')
    expect(env.getResult()).toBeNull()
    btnFinish.click()
    await Promise.resolve()
    expect(env.getResult()).not.toBeNull()
    env.runtime.destroy()
  })

  it('315 手機頁：推進拍點 1 -> 2 -> 3 時輸入框不失焦、草稿不消失', async () => {
    const baseView = {
      phase: 'playing',
      isSolo: false,
      bpm: 100,
      answerBeats: 4,
      inputMode: 1,
      topic: { pack: '經典', icon: '🍉', text: '水果' },
      topicIndex: 1,
      currentBeat: 1,
      remainingBeats: 4,
      beatSeq: 1,
      activePlayerId: 'p1',
      activePlayerName: '測試玩家1',
      activePlayerEmoji: '🐻',
      activePlayerHex: '#38bdf8',
      isMyTurn: true,
      turnSeq: 1,
      chainCount: 0,
      topicChainCount: 0,
      combo: 0,
      bestCombo: 0,
      totalMisses: 0,
      myScore: 0,
      myPasses: 0,
      myMisses: 0,
      recentWords: [],
      lastError: '',
      lastEvent: null,
      standings: [],
    }
    const mounted = mountPhone(RhythmChainPhone, { type: 'single-button', rhythmChainPad: true }, { rhythmChainView: baseView })
    await nextTick()
    const input = mounted.container.querySelector<HTMLInputElement>('[data-testid="rc-text-input"]')!
    input.focus()
    input.value = '西瓜'
    input.dispatchEvent(new Event('input'))
    await nextTick()

    mounted.state.data = { rhythmChainView: { ...baseView, currentBeat: 2, remainingBeats: 3, beatSeq: 2 } }
    await nextTick()
    mounted.state.data = { rhythmChainView: { ...baseView, currentBeat: 3, remainingBeats: 2, beatSeq: 3 } }
    await nextTick()

    expect(mounted.container.querySelector('[data-testid="rc-text-input"]')).toBe(input)
    expect(document.activeElement).toBe(input)
    expect(input.value).toBe('西瓜')
    mounted.unmount()
  })

  it('317 主畫面：新增詞泡泡與玩家離線重連不重建既有泡泡與按鈕，兩處捲動位置保留，含電視放大規則', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((k: string) =>
      k === 'webgl2' ? (makeFakeWebGL2() as unknown as WebGL2RenderingContext) : null,
    )
    const players = makePlayers(4)
    const env = createMockRuntime(game317, players, { inputMode: 1, turnSeconds: 15, rounds: 3 })
    await env.runtime.init()
    env.runtime.start()

    const btnPass = env.stage.querySelector<HTMLButtonElement>('[data-testid="wc-host-pass"]')!
    const btnSkip = env.stage.querySelector<HTMLButtonElement>('[data-testid="wc-host-skip"]')!
    const btnMiss = env.stage.querySelector<HTMLButtonElement>('[data-testid="wc-host-miss"]')!
    const btnFinish = env.stage.querySelector<HTMLButtonElement>('[data-testid="wc-host-finish"]')!
    const bubbleWall = env.stage.querySelector<HTMLElement>('#wc-bubble-wall')!
    const sidebarBody = env.stage.querySelector<HTMLElement>('#wc-sidebar-body')!

    const cur1 = players.find((p) => (env.latestByPlayer.get(p.id)?.wordChainView as any)?.isMyTurn)!
    env.sendInput(cur1.id, 'word', { text: '咖啡' })
    const cur2 = players.find((p) => (env.latestByPlayer.get(p.id)?.wordChainView as any)?.isMyTurn)!
    env.sendInput(cur2.id, 'word', { text: '奶茶' })

    const existingBubbles = Array.from(bubbleWall.children) as HTMLElement[]
    expect(existingBubbles.length).toBe(2)
    existingBubbles.forEach((node) => { node.style.animation = 'none' })
    bubbleWall.scrollTop = 65
    sidebarBody.scrollTop = 55

    // 送第 3 詞 + 玩家離線／重連
    const cur3 = players.find((p) => (env.latestByPlayer.get(p.id)?.wordChainView as any)?.isMyTurn)!
    env.sendInput(cur3.id, 'word', { text: '紅茶' })
    const idlePlayer = players.find((p) => p.id !== cur3.id)!
    env.runtime.playerConnection(idlePlayer.id, false)
    env.runtime.playerConnection(idlePlayer.id, true)

    expect(env.stage.querySelector('[data-testid="wc-host-pass"]')).toBe(btnPass)
    expect(env.stage.querySelector('[data-testid="wc-host-skip"]')).toBe(btnSkip)
    expect(env.stage.querySelector('[data-testid="wc-host-miss"]')).toBe(btnMiss)
    expect(env.stage.querySelector('[data-testid="wc-host-finish"]')).toBe(btnFinish)
    existingBubbles.forEach((node) => {
      expect(bubbleWall.contains(node)).toBe(true)
      expect(node.style.animation).not.toContain('wc-pop')
    })
    expect(bubbleWall.scrollTop).toBe(65)
    expect(sidebarBody.scrollTop).toBe(55)
    expect(hasTvLargeRuleWithoutPaddingRight('wc-stage-styles')).toBe(true)

    env.runtime.destroy()
  })

  it('317 手機頁：更新倒數時輸入框不失焦、草稿不消失', async () => {
    const baseView = {
      phase: 'playing',
      isSoloHost: false,
      inputMode: 1,
      theme: 2,
      round: 1,
      totalRounds: 3,
      turnSeconds: 12,
      remainingSec: 12,
      timerExpired: false,
      category: { id: 'c1', group: '生活', icon: '☕', title: '飲料', hint: '說出飲料' },
      currentPlayerId: 'p1',
      currentPlayerName: '測試玩家1',
      currentPlayerEmoji: '🐻',
      currentPlayerHex: '#38bdf8',
      isMyTurn: true,
      streak: 0,
      maxStreak: 0,
      roundWordCount: 0,
      totalWordCount: 0,
      recentWords: [],
      myScore: 0,
      myPasses: 0,
      myMisses: 0,
      lastError: '',
      lastEvent: null,
      standings: [],
    }
    const mounted = mountPhone(WordChainPhone, { type: 'single-button', wordChainPad: true }, { wordChainView: baseView })
    await nextTick()
    const input = mounted.container.querySelector<HTMLInputElement>('[data-testid="wc-text-input"]')!
    input.focus()
    input.value = '咖啡'
    input.dispatchEvent(new Event('input'))
    await nextTick()

    mounted.state.data = { wordChainView: { ...baseView, remainingSec: 8 } }
    await nextTick()

    expect(mounted.container.querySelector('[data-testid="wc-text-input"]')).toBe(input)
    expect(document.activeElement).toBe(input)
    expect(input.value).toBe('咖啡')
    mounted.unmount()
  })
})
