import { describe, expect, it } from 'vitest'
import { layoutFloatingLabels, layoutRespawnCapsules, wrapHudName } from './hud-layout'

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

describe('layoutFloatingLabels', () => {
  it('4 人同時掉落時浮字與復活膠囊、資訊框、公告框及在場名牌全數零重疊', () => {
    const infoBox = { x: 282, y: 92, w: 524, h: 152 }
    const bannerBox = { x: 960, y: 133, w: 748, h: 110 }
    const playerTags = [
      { x: 560, y: 280, w: 224, h: 56 },
      { x: 610, y: 310, w: 224, h: 56 },
    ]
    const hudObstacles = [infoBox, bannerBox, ...playerTags]
    const respawnPlaced = layoutRespawnCapsules(
      [
        { id: 'r1', x: 580, y: 330 },
        { id: 'r2', x: 590, y: 340 },
        { id: 'r3', x: 880, y: 930 },
        { id: 'r4', x: 910, y: 940 },
      ],
      { width: 1920, height: 1080, topSafe: 200, bottomSafe: 142, obstacles: hudObstacles },
    )
    const floatObstacles = [...hudObstacles, ...respawnPlaced.map(({ x, y, w, h }) => ({ x, y, w, h }))]
    const floatsPlaced = layoutFloatingLabels(
      [
        { id: 'f1', x: 580, y: 330, w: 210, h: 42 },
        { id: 'f2', x: 590, y: 340, w: 210, h: 42 },
        { id: 'f3', x: 880, y: 930, w: 210, h: 42 },
        { id: 'f4', x: 910, y: 940, w: 210, h: 42 },
      ],
      { width: 1920, height: 1080, gap: 10, topSafe: 200, bottomSafe: 142, obstacles: floatObstacles },
    )

    for (let i = 0; i < floatsPlaced.length; i++) {
      const a = floatsPlaced[i]
      expect(a.y + a.h / 2).toBeLessThanOrEqual(1080 - 142 + 0.5)
      expect(a.y - a.h / 2).toBeGreaterThanOrEqual(200 - 0.5)
      for (const ob of floatObstacles) {
        expect(intersects(a, ob, 10)).toBe(false)
      }
      for (let j = i + 1; j < floatsPlaced.length; j++) {
        expect(intersects(a, floatsPlaced[j], 10)).toBe(false)
      }
    }
  })
})

describe('wrapHudName', () => {
  it('12 字長名字在 4 人與 8 人名次卡寬度下完整折行不截短且每行不超寬', () => {
    const longName = '星光閃耀的藍綠髮少年ＡＢ'
    const measure4 = (s: string) => s.length * 16
    const lines4 = wrapHudName(longName, 298, measure4)
    expect(lines4.join('')).toBe(longName)
    for (const line of lines4) expect(measure4(line)).toBeLessThanOrEqual(298)

    const measure8 = (s: string) => s.length * 14
    const lines8 = wrapHudName(longName, 106, measure8)
    expect(lines8.length).toBe(2)
    expect(lines8.join('')).toBe(longName)
    expect(lines8.join('')).not.toContain('…')
    for (const line of lines8) expect(measure8(line)).toBeLessThanOrEqual(106)
  })
})
