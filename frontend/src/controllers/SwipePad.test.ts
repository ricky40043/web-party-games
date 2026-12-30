import { afterEach, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref } from 'vue'
import { InputSender } from '@/sdk/input'
import SwipeDirection from './SwipeDirection.vue'

let cleanup: () => void
afterEach(() => { cleanup?.(); vi.restoreAllMocks() })

function mount() {
  const send = vi.fn()
  const sender = new InputSender('054-arrow-route', 'round', send)
  const locked = ref<boolean | undefined>(false)
  const config = { type: 'multi-button' as const, swipeRepeatMs: 330 }
  const app = createApp({ render: () => h(SwipeDirection, { config, state: { locked: locked.value }, sender }) })
  const root = document.createElement('div')
  app.mount(root)
  cleanup = () => { app.unmount(); sender.stop() }
  const pad = root.querySelector<HTMLElement>('[data-testid="maze-swipe-pad"]')!
  const pointer = (type: string, x = 0) => {
    const e = new MouseEvent(type, { clientX: x, clientY: 0 })
    Object.defineProperty(e, 'pointerId', { value: 1 })
    pad.dispatchEvent(e)
  }
  const swipeRight = () => { pointer('pointerdown'); pointer('pointermove', 60); pointer('pointerup', 60) }
  return { root, pad, pointer, swipeRight, locked, sent: () => send.mock.calls.map(([, p]) => p.inputType) }
}

it('停止鈕、輕點、失去焦點都只通知主畫面一次', () => {
  const { root, pointer, swipeRight, sent } = mount()
  const button = root.querySelector('[data-testid="maze-swipe-stop"]')!
  button.dispatchEvent(new MouseEvent('click')) // 本來就沒在動：不送
  expect(sent()).toEqual([])
  swipeRight()
  button.dispatchEvent(new MouseEvent('pointerdown'))
  button.dispatchEvent(new MouseEvent('click'))
  expect(sent()).toEqual(['press', 'stop'])
  swipeRight() // 冷卻中，方向有記住但還沒送出
  pointer('pointerdown'); pointer('pointerup')
  expect(sent()).toEqual(['press', 'stop', 'stop'])
  swipeRight()
  window.dispatchEvent(new Event('blur'))
  expect(sent()).toEqual(['press', 'stop', 'stop', 'stop'])
})

it('遊戲自己鎖定時不送停止，鎖定前走的那步要算', async () => {
  const { swipeRight, locked, sent } = mount()
  swipeRight()
  locked.value = true
  await nextTick()
  expect(sent()).toEqual(['press'])
})

it('開局第一則狀態到達時，保留玩家剛滑的方向', async () => {
  const { pad, swipeRight, locked } = mount()
  locked.value = undefined
  await nextTick()
  swipeRight()
  locked.value = false
  await nextTick()
  expect(pad.dataset.direction).toBe('right')
})
