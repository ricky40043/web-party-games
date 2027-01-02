import { afterEach, expect, it, vi } from 'vitest'
import { createApp, h } from 'vue'
import { InputSender } from '@/sdk/input'
import Touchpad from './Touchpad.vue'

afterEach(() => { vi.restoreAllMocks() })

function mount(mode: 'free' | 'crank') {
  const send = vi.fn(), sender = new InputSender('057-constellation', 'round', send), errors = vi.fn()
  const app = createApp({ render: () => h(Touchpad, { config: { type: 'touchpad' as const, mode }, state: {}, sender }) })
  app.config.errorHandler = errors
  app.config.warnHandler = () => {}
  const root = document.createElement('div')
  app.mount(root)
  const pad = root.querySelector<HTMLElement>(`[data-testid="${mode === 'free' ? 'freepad' : 'crank'}"]`)!
  pad.setPointerCapture = () => {}
  pad.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect
  const fire = (type: string, x: number, y: number) => {
    const e = new MouseEvent(type, { clientX: x, clientY: y, buttons: type === 'pointerup' ? 0 : 1 })
    Object.defineProperty(e, 'pointerId', { value: 1 })
    pad.dispatchEvent(e)
  }
  return { app, sender, send, errors, fire }
}

it.each(['free', 'crank'] as const)('%s：手指按著時回合結束、面板已移除，遲到的事件不出錯也不再送輸入', (mode) => {
  const { app, sender, send, errors, fire } = mount(mode)
  fire('pointerdown', 20, 20)
  fire('pointermove', 80, 20)
  app.unmount()
  sender.stop()
  const before = send.mock.calls.length
  for (const type of ['pointermove', 'pointerup', 'pointercancel', 'pointerdown']) fire(type, 60, 60)
  expect(errors).not.toHaveBeenCalled()
  expect(send.mock.calls.length).toBe(before)
})

it('面板還在時，放開手指照常送出 down: 0', () => {
  const { app, sender, send, fire } = mount('free')
  fire('pointerdown', 20, 20)
  fire('pointerup', 50, 50)
  expect(send.mock.calls.some(([, p]) => p.inputType === 'drag' && p.inputData?.down === 0 && p.inputData?.x === 0.5)).toBe(true)
  app.unmount(); sender.stop()
})
