import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive } from 'vue'

const socket = reactive({ isConnected: true, joinRoom: vi.fn() })
vi.mock('@/stores/socket', () => ({ useSocketStore: () => socket }))
vi.mock('@/stores/ui', () => ({ useUIStore: () => ({ showWarning: vi.fn() }) }))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace: vi.fn() }) }))
vi.mock('@/utils/roomCheck', () => ({ checkRoom: async () => ({ status: 'ok' }) }))
vi.mock('@/components/CharacterScene.vue', () => ({ __esModule: true, default: { render: () => null } }))
vi.mock('@/components/CharacterPicker.vue', () => ({ __esModule: true, default: { render: () => null } }))
vi.mock('@/components/RoomCodeInput.vue', () => ({ __esModule: true, default: { render: () => null } }))
vi.mock('@/components/QrScanner.vue', () => ({ __esModule: true, default: { render: () => null } }))
import JoinView from './JoinView.vue'

let cleanup: () => void
let root: HTMLElement
beforeEach(() => {
  vi.useFakeTimers()
  socket.joinRoom.mockClear()
  root = document.createElement('div')
  const app = createApp({ render: () => h(JoinView, { roomId: '1234' }) })
  app.component('RouterLink', { render: () => null })
  app.mount(root)
  cleanup = () => app.unmount()
})
afterEach(() => { cleanup(); vi.useRealTimers() })
const button = () => root.querySelector<HTMLButtonElement>('[data-testid="join-btn"]')!

it('stops waiting when the server never answers and lets the player try again', async () => {
  await nextTick()
  button().click(); await nextTick()
  expect(socket.joinRoom).toHaveBeenCalledTimes(1)
  expect(button().disabled).toBe(true)
  await vi.advanceTimersByTimeAsync(7900)
  expect(button().disabled).toBe(true)
  await vi.advanceTimersByTimeAsync(200)
  expect(button().disabled).toBe(false)
  expect(root.textContent).toContain('請再按一次加入')
  button().click(); await nextTick()
  expect(socket.joinRoom).toHaveBeenCalledTimes(2)
  expect(root.textContent).not.toContain('請再按一次加入')
})
