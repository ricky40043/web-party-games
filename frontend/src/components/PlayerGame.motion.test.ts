import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, reactive, type App } from 'vue'
import PlayerGame from './PlayerGame.vue'

const mock = vi.hoisted(() => ({ room: null as any, send: vi.fn() }))
vi.mock('@/stores/room', () => ({ useRoomStore: () => mock.room }))
vi.mock('@/stores/socket', () => ({ useSocketStore: () => ({ send: mock.send }) }))
vi.mock('@/games/registry', () => ({
  loadGame: async () => ({
    thumbnail: '⛄',
    instructions: ['搖晃手機讓雪球變大'],
    controller: { type: 'shake' },
  }),
}))

describe('022 雪球滾動：遊戲開始前啟用體感', () => {
  let app: App
  let root: HTMLDivElement
  const permission = vi.fn<[], Promise<string>>()

  function emitMotion(x: number) {
    const event = new Event('devicemotion')
    Object.defineProperty(event, 'acceleration', { value: { x, y: 0, z: 0 } })
    window.dispatchEvent(event)
  }

  function inputs() {
    return mock.send.mock.calls.filter(([type]) => type === 'GAME_INPUT')
  }

  beforeEach(() => {
    mock.send.mockClear()
    permission.mockReset().mockResolvedValue('granted')
    vi.stubGlobal('isSecureContext', true)
    vi.stubGlobal('DeviceMotionEvent', { requestPermission: permission })
    mock.room = reactive({
      playerId: 'p1',
      me: { connected: true },
      round: {
        gameId: '022-snowball-roll', roundId: '', phase: 'instructions',
        roster: null as string[] | null,
      },
      controllerState: {},
      lastResult: null,
    })
    root = document.createElement('div')
    document.body.appendChild(root)
    app = createApp(PlayerGame)
    app.mount(root)
  })

  afterEach(() => {
    app.unmount()
    root.remove()
    vi.unstubAllGlobals()
  })

  async function enable() {
    const button = await vi.waitFor(() => {
      const el = root.querySelector<HTMLButtonElement>('[data-testid="enable-motion"]')
      expect(el).not.toBeNull()
      return el!
    })
    button.click()
    await vi.waitFor(() => expect(root.textContent).toContain('正在確認感測器'))
    emitMotion(0)
    await nextTick()
    expect(root.textContent).toContain('體感已啟用')
  }

  it('名單尚未建立時就能授權，倒數與正式遊玩不會重複要求權限', async () => {
    await enable()
    expect(permission).toHaveBeenCalledTimes(1)
    expect(root.querySelector('[data-testid="enable-motion"]')).toBeNull()
    for (const x of [20, -20, 20, -20]) emitMotion(x)
    expect(inputs()).toHaveLength(0)

    mock.room.round = { ...mock.room.round, roundId: 'r1', roster: ['p1'], phase: 'countdown' }
    await nextTick()
    for (const x of [20, -20, 20, -20]) emitMotion(x)
    expect(inputs()).toHaveLength(0)
    expect(root.querySelector('[data-testid="enable-motion"]')).toBeNull()

    mock.room.round.phase = 'playing'
    await nextTick()
    expect(root.textContent).toContain('用力搖！')
    expect(permission).toHaveBeenCalledTimes(1)
    for (const x of [20, -20, 20]) emitMotion(x)
    expect(inputs()).toHaveLength(1)
    expect(inputs()[0][1]).toMatchObject({ gameId: '022-snowball-roll', roundId: 'r1', inputType: 'shake', continuous: false })
  })

  it('拒絕授權可事先使用按鍵替代，不會在開打時再跳出體感開關', async () => {
    permission.mockResolvedValue('denied')
    const button = await vi.waitFor(() => {
      const el = root.querySelector<HTMLButtonElement>('[data-testid="enable-motion"]')
      expect(el).not.toBeNull()
      return el!
    })
    button.click()
    await vi.waitFor(() => expect(root.querySelector('[data-testid="btn-shake"]')).not.toBeNull())
    root.querySelector('[data-testid="btn-shake"]')!.dispatchEvent(new Event('pointerdown'))
    expect(inputs()).toHaveLength(0)
    mock.room.round = { ...mock.room.round, roundId: 'r2', roster: ['p1'], phase: 'playing' }
    await nextTick()
    root.querySelector('[data-testid="btn-shake"]')!.dispatchEvent(new Event('pointerdown'))
    expect(inputs()).toHaveLength(1)
    expect(inputs()[0][1]).toMatchObject({ inputType: 'shake', inputData: { fallback: true } })
    expect(permission).toHaveBeenCalledTimes(1)
  })
})
