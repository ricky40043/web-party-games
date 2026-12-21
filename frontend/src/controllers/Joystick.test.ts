import { afterEach, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref } from 'vue'
import { InputSender } from '@/sdk/input'
import Joystick from './Joystick.vue'

let cleanup: () => void
afterEach(() => { cleanup?.(); vi.restoreAllMocks() })

function mount() {
  const send = vi.fn()
  const sender = new InputSender('059-ice', 'round', send)
  const locked = ref(false)
  const config = { type: 'joystick' as const, actionButton: '衝刺', secondaryActionButton: '出擊' }
  const app = createApp({ render: () => h(Joystick, { config, state: { locked: locked.value }, sender }) })
  const root = document.createElement('div')
  app.mount(root)
  cleanup = () => { app.unmount(); sender.stop() }
  const stick = root.querySelector<HTMLElement>('[data-testid="joystick"]')!
  vi.spyOn(stick, 'getBoundingClientRect').mockReturnValue({ width: 100, top: 0, left: 0 } as DOMRect)
  function pointer(type: string, x = 100, y = 50, pointerId = 1) {
    const e = new MouseEvent(type, { clientX: x, clientY: y })
    Object.defineProperty(e, 'pointerId', { value: pointerId })
    stick.dispatchEvent(e)
  }
  return { root, pointer, locked, sent: () => send.mock.calls.map(([, packet]) => packet.inputData) }
}

it.each([['action', 'a'], ['secondary-action', 'b']])('sends a fresh direction before %s within one input interval', (button, id) => {
  const { root, pointer, sent } = mount()
  pointer('pointerdown')
  pointer('pointermove', 50, 0)
  root.querySelector('[data-testid="btn-' + button + '"]')!.dispatchEvent(new MouseEvent('pointerdown'))
  pointer('pointerup')
  expect(sent()).toEqual([{ x: 1, y: -0 }, { x: 0, y: 1 }, { id }, { x: 0, y: 0 }])
})

it.each(['pointercancel', 'lostpointercapture', 'blur', 'lock'])('clears a held stick on %s and ignores late moves', async event => {
  const { pointer, locked, sent } = mount()
  pointer('pointerdown')
  pointer('pointerdown', 50, 0, 2)
  pointer('pointerup', 50, 0, 2)
  if (event === 'blur') window.dispatchEvent(new Event('blur'))
  else if (event === 'lock') { locked.value = true; await nextTick() }
  else pointer(event)
  pointer('pointermove', 0, 50)
  pointer('pointerup')
  expect(sent()).toEqual([{ x: 1, y: -0 }, { x: 0, y: 0 }])
})

it('highlights the current direction and clears feedback on release', async () => {
  const { root, pointer } = mount()
  pointer('pointerdown', 100, 50)
  await nextTick()
  expect(root.querySelector('[data-moving="true"]')).toBeTruthy()
  expect(root.querySelectorAll('path')[1].getAttribute('stroke')).toBe('#ffe586')
  pointer('pointerup')
  await nextTick()
  expect(root.querySelector('[data-moving="true"]')).toBeNull()
})
