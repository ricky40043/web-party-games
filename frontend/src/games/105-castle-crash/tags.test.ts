import { expect, it } from 'vitest'
import { stackTags } from './tags'

it('8 個人擠在城門前，名牌也不會互相重疊或蓋到上方血條', () => {
  for (const y0 of [150, 400, 620]) {
    const tags = Array.from({ length: 8 }, (_, i) => ({ id: 'p' + i, x: 1130 + (i % 3) * 14, y: y0 + i * 9, w: 150 }))
    const at = [...stackTags(tags).values()]
    expect(at).toHaveLength(8)
    for (const a of at) {
      expect(a.y).toBeGreaterThanOrEqual(150)
      for (const b of at) if (a !== b) expect(Math.abs(a.y - b.y)).toBeGreaterThanOrEqual(32)
    }
  }
})
it('沒有擠在一起時，名牌留在自己頭上', () => {
  expect(stackTags([{ id: 'a', x: 300, y: 500, w: 150 }, { id: 'b', x: 700, y: 505, w: 150 }]).get('a')).toEqual({ x: 300, y: 500 })
})
