import { expect, it, vi } from 'vitest'
import type { Page } from '@playwright/test'
import { botJoystick } from '../../e2e/helpers'

vi.mock('@playwright/test', () => ({ expect: vi.fn() }))

it('校正結束後搖桿移位、縮放，每次推動都以新中心計算', async () => {
  const el = document.createElement('div')
  let box = new DOMRect(20, 100, 120, 120)
  el.getBoundingClientRect = () => box
  const events: [string, number, number][] = []
  for (const name of ['pointerdown', 'pointerup']) {
    el.addEventListener(name, e => events.push([name, (e as PointerEvent).clientX, (e as PointerEvent).clientY]))
  }
  const locator = {
    boundingBox: async () => box,
    evaluate: async (fn: (node: HTMLElement, arg: unknown) => void, arg: unknown) => fn(el, arg),
    dispatchEvent: async (type: string, init: MouseEventInit) => el.dispatchEvent(new MouseEvent(type, init)),
  }
  vi.stubGlobal('PointerEvent', MouseEvent)
  try {
    const stick = await botJoystick({ getByTestId: () => locator } as unknown as Page)
    await stick.move(1, 0)
    box = new DOMRect(60, 300, 160, 160)
    await stick.move(0, -1)
    await stick.release()
    expect(events.slice(0, 2)).toEqual([['pointerdown', 140, 160], ['pointerdown', 140, 300]])
    expect(events[2][0]).toBe('pointerup')
  } finally {
    vi.unstubAllGlobals()
  }
})
