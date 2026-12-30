// @vitest-environment jsdom
// 303～317 改成固定節點後的審查補測：換題要清乾淨、同名動畫要能重播、按鈕不能留著焦點
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ControllerState, GameResult, RosterPlayer } from '@/sdk/types'
import { GameRuntime } from '@/sdk/runtime'
import game305 from './305-draw-and-guess'
import { INK_PALETTE } from './305-draw-and-guess/logic'
import game308 from './308-party-bingo'
import game314 from './314-time-bomb-topic'
import game315 from './315-rhythm-word-chain'
import game316 from './316-bopomofo-blitz'
import game317 from './317-word-chain-arena'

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

/** 記下每張畫布被塗白幾次、畫了幾筆 */
const paints = new WeakMap<HTMLCanvasElement, { cleared: number; strokes: number }>()

function fake2d(canvas: HTMLCanvasElement) {
  const log = paints.get(canvas) ?? { cleared: 0, strokes: 0 }
  paints.set(canvas, log)
  return {
    fillRect: () => { log.cleared++; log.strokes = 0 },
    beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, arc: () => {},
    stroke: () => { log.strokes++ },
    fill: () => { log.strokes++ },
  }
}

/** 執行期間有沒有「關掉動畫→強制重排→再掛上」；少了任何一步，瀏覽器都不會重播同名動畫 */
function replays(el: HTMLElement, name: string, run: () => void): boolean {
  const atReflow: string[] = []
  Object.defineProperty(el, 'offsetWidth', { configurable: true, get: () => { atReflow.push(el.style.animation); return 100 } })
  run()
  delete (el as any).offsetWidth
  return atReflow.some((a) => !a.includes(name)) && el.style.animation.includes(name)
}

/** 滑鼠點擊：先取得焦點，再送出 detail=1 的 click */
function mouseClick(btn: HTMLElement) {
  btn.focus()
  btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
}

describe('303～317 局部更新審查', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, k: string) {
      return (k === 'webgl2' ? makeFakeWebGL2() : k === '2d' ? fake2d(this) : null) as any
    } as any)
  })
  afterEach(() => {
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  async function boot(game: any, count: number, options: Record<string, number>) {
    const env = createMockRuntime(game, makePlayers(count), options)
    await env.runtime.init()
    env.runtime.start()
    return env
  }

  for (const by of ['主持人', '描述者'] as const) {
    it(`305 ${by}換一題後，大螢幕不留上一題的筆跡`, async () => {
      const env = await boot(game305, 4, { rounds: 4, turnSeconds: 60 })
      const view = env.latestByPlayer.get('p1')?.drawGuessView as any
      const describerId = view.describerId as string
      const drawer = ['p1', 'p2', 'p3', 'p4'].find((id) => id !== describerId)!
      const canvas = () => env.stage.querySelector<HTMLCanvasElement>(`canvas[data-canvas-id="${drawer}"]`)!
      env.sendInput(drawer, 'ink', { seq: view.seq, id: 1, c: INK_PALETTE[0], w: 10, pts: [10, 10, 60, 60, 90, 20] })
      expect(paints.get(canvas())!.strokes).toBe(1)

      if (by === '主持人') env.stage.querySelector<HTMLButtonElement>('[data-act="skip"]')!.click()
      else env.sendInput(describerId, 'skip')
      expect(paints.get(canvas())!.strokes).toBe(0)
      env.runtime.destroy()
    })
  }

  it('308 每次開球都重播彈跳動畫，不是只有第一球', async () => {
    const env = await boot(game308, 4, { boardSize: 5, targetLines: 3, callSeconds: 8 })
    const core = env.stage.querySelector<HTMLElement>('.pb-ball-core')!
    const call = env.stage.querySelector<HTMLButtonElement>('[data-testid="bingo-host-call"]')!
    call.click()
    const first = core.textContent
    env.runtime.step(1)
    env.runtime.step(1)
    expect(replays(core, 'pb-pop', () => call.click())).toBe(true)
    expect(core.textContent).not.toBe(first)
    env.runtime.destroy()
  })

  it('314 引爆後有人斷線造成重畫，震動與閃光仍播完；下一次引爆會重播', async () => {
    const env = await boot(game314, 4, { inputMode: 0, rounds: 3 })
    const root = env.stage.querySelector<HTMLElement>('[data-phase]') ?? (env.stage.querySelector('.ps-root') as HTMLElement)
    const flash = () => env.stage.querySelector<HTMLElement>('[style*="tb-flash"]')
    const untilBoom = (want: boolean) => { for (let i = 0; i < 400 && !!flash() !== want; i++) env.runtime.step(0.25) }
    untilBoom(true)
    const first = flash()
    expect(first).not.toBeNull()
    env.runtime.playerConnection('p4', false)
    expect(flash()).toBe(first)
    expect(root.style.animation).toContain('tb-screen-shake')

    untilBoom(false)
    expect(root.style.animation).not.toContain('tb-screen-shake')
    untilBoom(true)
    expect(flash()).not.toBeNull()
    expect(flash()).not.toBe(first)
    env.runtime.destroy()
  })

  it('315 每一拍都重播節拍動畫（含連續的普通拍）；沒換拍時不重播', async () => {
    const env = await boot(game315, 4, { inputMode: 1, bpm: 120, answerBeats: 4 })
    const orb = env.stage.querySelector<HTMLElement>('[data-rc-beat-orb]')!
    const beats: string[] = []
    for (let i = 0; i < 12 && beats.length < 2; i++) {
      const before = orb.textContent
      const played = replays(orb, 'rc-beat-pop', () => env.runtime.step(0.25))
      if (orb.textContent === before) continue
      beats.push(orb.textContent!)
      expect(played, `第 ${beats.length + 1} 拍`).toBe(true)
    }
    expect(beats).toHaveLength(2)
    expect(replays(orb, 'rc-beat-pop', () => env.runtime.playerConnection('p4', false))).toBe(false)
    env.runtime.destroy()
  })

  it('316 換題後待審名單不留上一題的人', async () => {
    const env = await boot(game316, 4, { inputMode: 1, letterCount: 2, roundSeconds: 20, rounds: 5 })
    env.sendInput('p1', 'answer', { text: '龘龘' })
    env.sendInput('p2', 'answer', { text: '龜龜' })
    const waiting = env.stage.querySelector<HTMLElement>('[data-bp-judge-waiting]')!
    expect(waiting.textContent).toContain('龜龜')

    env.stage.querySelector<HTMLButtonElement>('[data-testid="bp-host-next"]')!.click()
    env.sendInput('p3', 'answer', { text: '鱻鱻' })
    expect(env.stage.querySelector('[data-bp-judge-card]')!.textContent).toContain('鱻鱻')
    expect(waiting.textContent).not.toContain('龜龜')
    expect(waiting.style.display).toBe('none')
    env.runtime.destroy()
  })

  it.each([
    ['315', game315, 'rc-host-miss', { inputMode: 0, bpm: 120, answerBeats: 4 }],
    ['316', game316, 'bp-judge-pass', { inputMode: 1, letterCount: 2, roundSeconds: 20, rounds: 5 }],
    ['317', game317, 'wc-host-miss', { inputMode: 0, theme: 2, turnSeconds: 12, rounds: 3 }],
  ] as const)('%s 滑鼠點過的按鈕不留焦點，空白鍵才不會再按一次同一顆', async (id, game, testid, options) => {
    const env = await boot(game, 4, options)
    if (id === '316') {
      env.sendInput('p1', 'answer', { text: '龘龘' })
      env.sendInput('p2', 'answer', { text: '龜龜' })
    }
    const btn = env.stage.querySelector<HTMLButtonElement>(`[data-testid="${testid}"]`)!
    mouseClick(btn)
    expect(document.activeElement).not.toBe(btn)
    // 用鍵盤操作（detail=0）的人要保留焦點
    btn.focus()
    btn.click()
    expect(document.activeElement).toBe(btn)
    env.runtime.destroy()
  })
})
