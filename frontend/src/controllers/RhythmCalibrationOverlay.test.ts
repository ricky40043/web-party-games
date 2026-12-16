import { afterEach, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { serverClock } from '@/sdk/clock'
import { InputSender } from '@/sdk/input'
import type { ControllerConfig } from '@/sdk/types'
import RhythmCalibrationOverlay from './RhythmCalibrationOverlay.vue'

let cleanup: (() => void) | undefined
afterEach(() => {
  cleanup?.()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

function mount(gameId: string, config: ControllerConfig) {
  const time = vi.spyOn(serverClock, 'now').mockReturnValue(10_000)
  const send = vi.fn()
  const sender = new InputSender(gameId, 'test', send)
  const root = document.createElement('div')
  const app = createApp(RhythmCalibrationOverlay, {
    config, sender,
    calibration: { gameId, round: 'test', originServerMs: 10_000, endsServerMs: 20_000, beatMs: 500, bpm: 120 },
  })
  app.mount(root)
  cleanup = () => { app.unmount(); sender.stop() }
  function tap(id: string, beat: number, delta = 60) {
    time.mockReturnValue(10_000 + beat * 500 + delta)
    root.querySelector(`[data-testid="${id}"]`)!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
  }
  return { root, send, tap, time }
}

it.each([['018', 2], ['019', 3], ['020', 2], ['033', 4], ['035', 1], ['036', 2]] as const)(
  'measures %s on real lanes, rejecting pre-count, wrong-lane and same-beat duplicates',
  async (id, lanes) => {
    const { root, send, tap } = mount(id + '-test', { type: 'rhythm', lanes })
    expect(root.querySelectorAll('[data-testid^="lane-"]')).toHaveLength(lanes)
    tap('lane-0', 0)
    if (lanes > 1) tap('lane-1', 1)
    expect(send).not.toHaveBeenCalled()
    for (let i = 0; i < 5; i++) {
      tap('lane-' + i % lanes, i + 1)
      tap('lane-' + (i + 1) % lanes, i + 1)
    }
    expect(send).toHaveBeenCalledTimes(6)
    expect(send.mock.lastCall?.[1]).toMatchObject({ inputType: 'rhythm-cal-done', inputData: { offsetMs: 60 } })
    await nextTick()
    expect(root.textContent).toContain('校正完成')
  },
)

it.each([['250-test', '抽布', 0, 50], ['251-test', '揮棒', 50, 0]] as const)(
  '%s requires the matching stick direction held when pressing the action',
  (id, actionButton, clientX, clientY) => {
    const { root, send, tap } = mount(id, { type: 'joystick', actionButton })
    const stick = root.querySelector<HTMLElement>('[data-testid="joystick"]')!
    vi.spyOn(stick, 'getBoundingClientRect').mockReturnValue({ width: 100, top: 0, left: 0 } as DOMRect)
    tap('btn-action', 1)
    stick.dispatchEvent(new MouseEvent('pointerdown', { clientX: 100, clientY: 50 }))
    tap('btn-action', 2)
    expect(send).not.toHaveBeenCalled()
    stick.dispatchEvent(new MouseEvent('pointerdown', { clientX, clientY }))
    tap('btn-action', 3)
    expect(send.mock.lastCall?.[1]).toMatchObject({ inputType: 'rhythm-cal-progress', inputData: { taps: 1 } })
  },
)

it.each([['034-test', 'any', '指揮'], ['265-test', 'forward', '模擬穿刺']] as const)(
  '%s uses the game motion controller including its fallback on devices without sensors',
  (id, swingDirection, label) => {
    const { root, send, tap } = mount(id, { type: 'swing', rhythmTap: true, swingDirection })
    expect(root.querySelector('[data-testid="btn-swing"]')?.textContent).toContain(label)
    for (let i = 1; i <= 5; i++) tap('btn-swing', i, -40)
    expect(send.mock.lastCall?.[1]).toMatchObject({ inputType: 'rhythm-cal-done', inputData: { offsetMs: -40 } })
  },
)

it.each([['034-test', 'any'], ['265-test', 'forward']] as const)(
  '%s measures device-motion peaks, not the later event confirming the gesture',
  async (id, swingDirection) => {
    vi.stubGlobal('isSecureContext', true)
    vi.stubGlobal('DeviceMotionEvent', class extends Event {})
    let t = 100
    vi.spyOn(performance, 'now').mockImplementation(() => t)
    const { root, send, time } = mount(id, { type: 'swing', rhythmTap: true, swingDirection })
    function motion(ms: number, y = 0, z = 0) {
      t = ms
      time.mockReturnValue(10_000 + t)
      const e = new Event('devicemotion')
      Object.defineProperty(e, 'timeStamp', { value: t })
      window.dispatchEvent(Object.assign(e, { acceleration: { x: 0, y, z } }))
    }
    motion(100)
    await nextTick()
    expect(root.querySelector('[data-testid="btn-swing"]')).toBeNull()
    for (let beat = 1; beat <= 5; beat++) {
      const peak = beat * 500 + 50
      motion(peak - 160)
      motion(peak - 80)
      if (swingDirection === 'forward') {
        motion(peak, 0, -15)
        motion(peak + 16, 0, -9)
      } else {
        motion(peak, -15)
        motion(peak + 16, -9)
      }
      motion(peak + 32)
    }
    expect(send.mock.lastCall?.[1]).toMatchObject({ inputType: 'rhythm-cal-done', inputData: { offsetMs: 50 } })
  },
)
