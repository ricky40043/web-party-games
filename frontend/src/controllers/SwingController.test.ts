import { afterEach, expect, it, vi } from 'vitest'
import { createApp, h } from 'vue'
import { InputSender } from '@/sdk/input'
import SwingController from './SwingController.vue'

let cleanup: () => void
afterEach(() => { cleanup?.(); vi.restoreAllMocks() })

function mount() {
  const send = vi.fn()
  const sender = new InputSender('014-pancake-flip', 'round', send)
  const root = document.createElement('div')
  const app = createApp({ render: () => h(SwingController, {
    config: { type: 'swing', swingDirection: 'up' }, state: {}, sender,
  }) })
  app.mount(root)
  cleanup = () => { app.unmount(); sender.stop() }
  const button = root.querySelector('[data-testid="btn-swing"]')!
  const clock = vi.spyOn(performance, 'now')
  const pointer = (name: string, time: number, processed: number, id = 1) => {
    clock.mockReturnValue(processed)
    const event = new MouseEvent(name)
    Object.defineProperties(event, { timeStamp: { value: time }, pointerId: { value: id } })
    button.dispatchEvent(event)
  }
  return { pointer, powers: () => send.mock.calls.map(([, packet]) => packet.inputData.power) }
}

it('放開事件延後處理時仍依手指實際按住時間計算', () => {
  const { pointer, powers } = mount()
  pointer('pointerdown', 100, 100)
  pointer('pointerup', 145, 850)
  expect(powers()).toEqual([.05])
})

it('第二指放開不會結束第一指的蓄力，取消後不出手', () => {
  const { pointer, powers } = mount()
  pointer('pointerdown', 100, 100)
  pointer('pointerup', 110, 110, 2)
  pointer('pointerup', 550, 550)
  pointer('pointerdown', 800, 800)
  pointer('pointercancel', 900, 900)
  pointer('pointerup', 990, 990)
  expect(powers()).toEqual([.5])
})
