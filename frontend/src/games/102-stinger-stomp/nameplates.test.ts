import { expect, it } from 'vitest'
import { layoutPlates, overlaps } from './nameplates'

const queen = { x: 960, y: 504, w: 500, h: 342 }
const party = Array.from({ length: 8 }, (_, i) => ({ x: 945 + i * 4, y: 514, w: 158 }))

it('八人同一個落點仍保留八個號碼，不擋蜂后、不重疊', () => {
  const plates = layoutPlates(party, queen, [])
  expect(plates).toHaveLength(8)
  plates.forEach((plate, i) => {
    expect(plate.w).toBe(44)
    expect(overlaps(plate, queen)).toBe(false)
    expect(plates.slice(0, i).some((other) => overlaps(plate, other))).toBe(false)
  })
  expect(layoutPlates(party, queen, plates)).toEqual(plates)
})

it('遠離蜂后會恢復姓名，靠近邊緣避開 HUD 並留在畫面內', () => {
  const normal = [{ x: 230, y: 560, w: 148 }]
  expect(layoutPlates(normal, queen, layoutPlates(party, queen, []))[0]).toEqual({ ...normal[0], h: 44 })
  for (const x of [10, 1910])
    for (const y of [130, 1070]) {
      const boss = { ...queen, x, y }
      const plates = layoutPlates(
        party.map((p) => ({ ...p, x, y })),
        boss,
        [],
      )
      plates.forEach((p, i) => {
        expect(p.x - p.w / 2).toBeGreaterThanOrEqual(0)
        expect(p.x + p.w / 2).toBeLessThanOrEqual(1920)
        expect(p.y - p.h / 2).toBeGreaterThan(142)
        expect(p.y + p.h / 2).toBeLessThanOrEqual(1080)
        expect(overlaps(p, boss)).toBe(false)
        expect(plates.slice(0, i).some((other) => overlaps(p, other))).toBe(false)
      })
    }
})

it('蜂后就在玩家頭頂時，號碼移向側邊而非落到臉上', () => {
  const [plate] = layoutPlates([{ x: 960, y: 670, w: 130 }], queen, [])
  expect(Math.abs(plate.x - 960)).toBeGreaterThan(65)
  expect(overlaps(plate, queen)).toBe(false)
})
