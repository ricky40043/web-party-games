// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { ensurePartyStageStyles } from './party-stage'
import { cssAt } from './css-cascade.test-util'

describe('party-stage .ps-roster-strip', () => {
  it('1920x1080 與 1280x720 採 safe center 與可換行不裁掉兩端玩家；手機窄寬維持水平捲動', () => {
    ensurePartyStageStyles()
    const css = [...document.head.querySelectorAll('style')].find((s) => s.textContent?.includes('.ps-roster-strip'))?.textContent ?? ''
    expect(css).toContain('.ps-roster-strip')

    for (const [w, h] of [[1920, 1080], [1280, 720]]) {
      const at = cssAt(css, w, h)
      expect(at('.ps-roster-strip', 'flex-wrap'), `${w}x${h} wrap`).toBe('wrap')
      expect(at('.ps-roster-strip', 'justify-content'), `${w}x${h} justify`).toBe('safe center')
      expect(at('.ps-roster-strip', 'overflow'), `${w}x${h} overflow`).toBe('visible')
      expect(at('.ps-roster-strip > *', 'min-width'), `${w}x${h} child min-width`).toBe('0')
      expect(at('.ps-roster-strip > *', 'flex'), `${w}x${h} child flex`).toBe('0 1 auto')
    }

    const mobileAt = cssAt(css, 390, 844)
    expect(mobileAt('.ps-roster-strip', 'flex-wrap')).toBe('nowrap')
    expect(mobileAt('.ps-roster-strip', 'justify-content')).toBe('flex-start')
    expect(mobileAt('.ps-roster-strip', 'overflow-x')).toBe('auto')
  })
})
