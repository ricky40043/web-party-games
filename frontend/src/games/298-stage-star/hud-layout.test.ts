import { describe, expect, it } from 'vitest'
import { layoutRespawnCapsules } from './hud-layout'

function intersects(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }, gap = 0) {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap - 0.5 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + gap - 0.5
}

describe('layoutRespawnCapsules', () => {
  it('8 人完全同點掉落仍零重疊且全在安全區內', () => {
    const items = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, x: 520, y: 420 }))
    const placed = layoutRespawnCapsules(items, { width: 1920, height: 1080 })
    expect(placed).toHaveLength(8)
    for (let i = 0; i < placed.length; i++) {
      const a = placed[i]
      expect(a.x - a.w / 2).toBeGreaterThanOrEqual(24 - 0.5)
      expect(a.x + a.w / 2).toBeLessThanOrEqual(1920 - 24 + 0.5)
      expect(a.y - a.h / 2).toBeGreaterThanOrEqual(195 - 0.5)
      expect(a.y + a.h / 2).toBeLessThanOrEqual(1080 - 128 + 0.5)
      for (let j = i + 1; j < placed.length; j++) {
        expect(intersects(a, placed[j], 10)).toBe(false)
      }
    }
  })

  it('掉落位置靠邊界或底部名次條時自動夾回安全區', () => {
    const placed = layoutRespawnCapsules(
      [
        { id: 'top', x: 10, y: 20 },
        { id: 'bottom', x: 1910, y: 1070 },
      ],
      { width: 1920, height: 1080 },
    )
    expect(placed[0].x - placed[0].w / 2).toBeGreaterThanOrEqual(24 - 0.5)
    expect(placed[0].y - placed[0].h / 2).toBeGreaterThanOrEqual(195 - 0.5)
    expect(placed[1].x + placed[1].w / 2).toBeLessThanOrEqual(1920 - 24 + 0.5)
    expect(placed[1].y + placed[1].h / 2).toBeLessThanOrEqual(1080 - 128 + 0.5)
  })

  it('會避開在場角色頭上名牌障礙區', () => {
    const obstacle = { x: 660, y: 400, w: 180, h: 48 }
    const [placed] = layoutRespawnCapsules(
      [{ id: 'p1', x: 660, y: 400 }],
      { width: 1920, height: 1080, obstacles: [obstacle] },
    )
    expect(intersects(placed, obstacle, 8)).toBe(false)
  })
})
