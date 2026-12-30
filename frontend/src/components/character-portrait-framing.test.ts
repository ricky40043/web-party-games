import { describe, expect, it } from 'vitest'
import { portraitBgClass, portraitImgClass, shouldZoomAvatarHead } from './character-portrait-framing'

describe('character-portrait-framing', () => {
  it('對半身人型立繪（索隆、香吉士、羅、鳴人、學院制服）在圓形頭像中放大並對齊頭部', () => {
    for (const id of ['zoro', 'sanji', 'law', 'naruto', 'vroid-cis-meimi']) {
      expect(shouldZoomAvatarHead(id)).toBe(true)
      const cls = portraitImgClass(id, { avatar: true })
      expect(cls).toContain('object-top')
      expect(cls).toContain('scale-[1.68]')
      expect(cls).toContain('rgba(255,255,255,0.72)')
    }
  })

  it('已為頭肩特寫的立繪（原創動物、單圖重建角色、皮卡丘）不額外放大避免裁耳', () => {
    for (const id of ['bunny', 'pig', 'cat', 'panda', 'chick', 'anya', 'conan', 'pikachu']) {
      expect(shouldZoomAvatarHead(id)).toBe(false)
      const cls = portraitImgClass(id, { avatar: true })
      expect(cls).not.toContain('scale-[1.68]')
      expect(cls).toContain('object-cover')
    }
  })

  it('選角卡片不使用過暗純 indigo-950，改採較亮漸層底', () => {
    const cardBg = portraitBgClass(false)
    expect(cardBg).toContain('#475569')
    expect(cardBg).not.toBe('bg-indigo-950')
    expect(portraitImgClass('zoro', { view: 'full', avatar: false })).toContain('object-contain')
    expect(portraitImgClass('zoro', { view: 'head', avatar: false })).not.toContain('scale-[1.68]')
  })
})
