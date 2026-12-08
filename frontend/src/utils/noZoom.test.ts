import { describe, expect, it } from 'vitest'
import { installNoZoom } from './noZoom'

describe('installNoZoom', () => {
  it('prevents Safari gesturestart and multi-touch pinch zoom', () => {
    const uninstall = installNoZoom(document)
    try {
      const g = new Event('gesturestart', { cancelable: true })
      document.dispatchEvent(g)
      expect(g.defaultPrevented).toBe(true)

      const pinch = new Event('touchmove', { cancelable: true })
      Object.defineProperty(pinch, 'touches', { value: [{}, {}] })
      document.dispatchEvent(pinch)
      expect(pinch.defaultPrevented).toBe(true)

      const single = new Event('touchmove', { cancelable: true })
      Object.defineProperty(single, 'touches', { value: [{}] })
      document.dispatchEvent(single)
      expect(single.defaultPrevented).toBe(false)
    } finally {
      uninstall()
    }
  })
})
