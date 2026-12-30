// @vitest-environment jsdom
import { createApp, defineComponent, h, nextTick, type App } from 'vue'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ preload: vi.fn(), init: vi.fn(), start: vi.fn() }))

vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('@/controllers/async-phone-controllers', () => ({ preloadPhoneControllers: m.preload }))
vi.mock('@/controllers/ControllerPanel.vue', () => ({
  default: defineComponent({ render: () => h('div', { 'data-testid': 'fake-panel' }) }),
}))
vi.mock('@/sdk/runtime', () => ({
  GameRuntime: class {
    init = m.init
    start = m.start
    input() {}
    pause() {}
    resume() {}
    destroy() {}
  },
}))
vi.mock('@/games/registry', async (original) => {
  const real = await original<typeof import('@/games/registry')>()
  return {
    ...real,
    loadGame: vi.fn(async (id: string) => {
      const meta = real.playableGames.find((g) => g.gameId === id)!
      return { gameId: id, meta, controller: { type: 'rhythm', voyageRoll: true }, instructions: [] }
    }),
  }
})

import LocalPractice from './LocalPractice.vue'

const ID = '297-star-voyage'
const ok = [{ status: 'fulfilled', value: {} }]
const failed = [{ status: 'rejected', reason: new Error('Failed to fetch dynamically imported module') }]
let app: App | undefined
let root: HTMLDivElement

async function flush() {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve()
    await nextTick()
  }
}
const click = async (testid: string) => {
  root.querySelector<HTMLElement>(`[data-testid="${testid}"]`)!.click()
  await flush()
}

beforeEach(async () => {
  vi.clearAllMocks()
  m.init.mockResolvedValue(undefined)
  root = document.body.appendChild(document.createElement('div'))
  app = createApp(LocalPractice, { initialGame: ID })
  app.mount(root)
  await flush()
})
afterEach(() => {
  app?.unmount()
  root.remove()
})

it('試玩等手機畫面下載好才開始，下載時間不會吃掉限時校正', async () => {
  let done!: (v: unknown) => void
  m.preload.mockReturnValue(new Promise((resolve) => { done = resolve }))
  await click('practice-start')
  expect(m.preload).toHaveBeenCalledWith([ID])
  expect(root.textContent).toContain('載入遊戲中…')
  expect(m.init).not.toHaveBeenCalled()

  done(ok)
  await flush()
  expect(m.init).toHaveBeenCalledTimes(1)
  expect(m.start).toHaveBeenCalledTimes(1)
  expect(root.textContent).not.toContain('載入遊戲中…')
})

it('手機畫面下載失敗會顯示錯誤，不卡在載入中，按重來可以再試', async () => {
  m.preload.mockResolvedValueOnce(failed).mockResolvedValueOnce(ok)
  await click('practice-start')
  expect(root.textContent).toContain('操作介面載入失敗')
  expect(root.textContent).not.toContain('載入遊戲中…')
  expect(m.init).not.toHaveBeenCalled()

  await click('practice-restart')
  expect(m.start).toHaveBeenCalledTimes(1)
  expect(root.textContent).not.toContain('操作介面載入失敗')
})
