import { describe, expect, it } from 'vitest'
import { computeJoinCardScrollTop, evaluateKeyboardViewport } from './mobileKeyboardAlign'

describe('mobileKeyboardAlign', () => {
  it('returns null when the join card is already aligned within tolerance', () => {
    expect(
      computeJoinCardScrollTop({
        rootScrollTop: 120,
        rootTop: 0,
        cardTop: 9,
        visualViewportOffsetTop: 0,
        marginTop: 8,
        tolerance: 2,
      }),
    ).toBeNull()
  })

  it('computes scrollTop accounting for iOS visualViewport offsetTop and clamps at 0', () => {
    expect(
      computeJoinCardScrollTop({
        rootScrollTop: 100,
        rootTop: 0,
        cardTop: 220,
        visualViewportOffsetTop: 40,
        marginTop: 8,
      }),
    ).toBe(272)

    expect(
      computeJoinCardScrollTop({
        rootScrollTop: 20,
        rootTop: 0,
        cardTop: -80,
        visualViewportOffsetTop: 0,
        marginTop: 8,
      }),
    ).toBe(0)
  })

  it('uses rootTop when visualViewport offsetTop is smaller', () => {
    expect(
      computeJoinCardScrollTop({
        rootScrollTop: 50,
        rootTop: 60,
        cardTop: 168,
        visualViewportOffsetTop: 12,
        marginTop: 8,
      }),
    ).toBe(150)
  })

  it('tracks keyboard open and close transitions accurately', () => {
    // Small toolbar shift does not trigger keyboardSeen.
    expect(
      evaluateKeyboardViewport({
        baselineHeight: 660,
        currentHeight: 600,
        keyboardSeen: false,
      }),
    ).toEqual({ keyboardSeen: false, shouldFinish: false })

    // Keyboard opens.
    expect(
      evaluateKeyboardViewport({
        baselineHeight: 660,
        currentHeight: 340,
        keyboardSeen: false,
      }),
    ).toEqual({ keyboardSeen: true, shouldFinish: false })

    // Keyboard still partially open.
    expect(
      evaluateKeyboardViewport({
        baselineHeight: 660,
        currentHeight: 590,
        keyboardSeen: true,
      }),
    ).toEqual({ keyboardSeen: true, shouldFinish: false })

    // Keyboard dismissed.
    expect(
      evaluateKeyboardViewport({
        baselineHeight: 660,
        currentHeight: 640,
        keyboardSeen: true,
      }),
    ).toEqual({ keyboardSeen: true, shouldFinish: true })
  })
})
