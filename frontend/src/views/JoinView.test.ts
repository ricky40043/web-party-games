import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive } from 'vue'

const socket = reactive({ isConnected: true, joinRoom: vi.fn() })
vi.mock('@/stores/socket', () => ({ useSocketStore: () => socket }))
vi.mock('@/stores/ui', () => ({ useUIStore: () => ({ showWarning: vi.fn() }) }))
const replace = vi.hoisted(() => vi.fn())
vi.mock('vue-router', () => ({ useRouter: () => ({ replace }) }))
const checkRoom = vi.hoisted(() => vi.fn())
vi.mock('@/utils/roomCheck', () => ({ checkRoom }))
vi.mock('@/components/CharacterScene.vue', () => ({ __esModule: true, default: { render: () => null } }))
const picker = vi.hoisted(() => ({ attrs: {} as Record<string, any> }))
vi.mock('@/components/CharacterPicker.vue', () => ({
  __esModule: true,
  default: { inheritAttrs: false, render(this: any) { picker.attrs = this.$attrs; return null } },
}))
vi.mock('@/components/RoomCodeInput.vue', () => ({ __esModule: true, default: { render: () => null } }))
vi.mock('@/components/QrScanner.vue', () => ({ __esModule: true, default: { render: () => null } }))
import JoinView from './JoinView.vue'

let cleanup: () => void
let root: HTMLElement
beforeEach(() => {
  vi.useFakeTimers()
  socket.joinRoom.mockClear()
  socket.isConnected = true
  replace.mockClear()
  checkRoom.mockReset().mockResolvedValue({ status: 'ok' })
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

// 跟 CharacterPicker 按下「確認選角並加入」時送出的事件順序相同
async function confirmCharacter(id = 'zoro') {
  expect(picker.attrs['can-queue-join']).toBe(true)
  picker.attrs.onConfirmIntent()
  picker.attrs['onUpdate:modelValue'](id)
  await nextTick()
}
const connect = async (value: boolean) => { socket.isConnected = value; await nextTick(); await vi.advanceTimersByTimeAsync(0) }

it('還沒連上就確認選角：顯示連線中，連上後只自動加入一次', async () => {
  await connect(false)
  await confirmCharacter()
  expect(socket.joinRoom).not.toHaveBeenCalled()
  expect(root.querySelector('[data-testid="join-waiting"]')?.textContent).toContain('連線中…')
  expect(button().textContent).toContain('連線中…')
  expect(button().disabled).toBe(true)

  await connect(true)
  expect(socket.joinRoom).toHaveBeenCalledTimes(1)
  expect(socket.joinRoom).toHaveBeenCalledWith('1234', '', 'zoro')
  expect(root.querySelector('[data-testid="join-waiting"]')).toBeNull()

  await connect(false)
  expect(root.textContent).toContain('連線中斷，請再按一次加入')
  await connect(true)
  expect(socket.joinRoom).toHaveBeenCalledTimes(1)
})

it('查房間途中連線又斷又連，仍只加入一次', async () => {
  await connect(false)
  await confirmCharacter()
  const answers: ((v: unknown) => void)[] = []
  checkRoom.mockImplementation(() => new Promise((resolve) => answers.push(resolve)))
  await connect(true)
  await connect(false)
  await connect(true)
  expect(answers).toHaveLength(2)
  answers.forEach((done) => done({ status: 'ok' }))
  await vi.advanceTimersByTimeAsync(0)
  expect(socket.joinRoom).toHaveBeenCalledTimes(1)
})

it('一直連不上會提示並取消，之後連上也不會自己加入', async () => {
  await connect(false)
  await confirmCharacter()
  await vi.advanceTimersByTimeAsync(15000)
  expect(root.textContent).toContain('一直連不上伺服器')
  expect(button().disabled).toBe(false)
  await connect(true)
  expect(socket.joinRoom).not.toHaveBeenCalled()
  button().click(); await nextTick()
  expect(socket.joinRoom).toHaveBeenCalledTimes(1)
})

it('連上後發現房間不存在或已滿：清楚提示，不加入', async () => {
  await connect(false)
  await confirmCharacter()
  checkRoom.mockResolvedValue({ status: 'full', message: '房間人數已滿（最多 8 人）' })
  await connect(true)
  expect(root.textContent).toContain('房間人數已滿')
  expect(root.querySelector('[data-testid="join-waiting"]')).toBeNull()

  await connect(false)
  button().click(); await nextTick()
  checkRoom.mockResolvedValue({ status: 'not_found', message: '找不到這個房間' })
  await connect(true)
  expect(replace).toHaveBeenCalledWith('/')
  expect(socket.joinRoom).not.toHaveBeenCalled()
})

it('漩渦動畫播放中斷線，動畫結束後改為等待連線', async () => {
  picker.attrs.onConfirmIntent()
  picker.attrs.onTransition(true)
  await connect(false)
  picker.attrs['onUpdate:modelValue']('zoro')
  picker.attrs.onTransition(false)
  await nextTick()
  expect(socket.joinRoom).not.toHaveBeenCalled()
  await connect(true)
  expect(socket.joinRoom).toHaveBeenCalledTimes(1)
})
