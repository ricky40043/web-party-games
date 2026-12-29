import { expect, it } from 'vitest'
import { LeafLogic, type Side } from './logic'

it('131 跳躍時從藤蔓前面繞過去，起跳與落地都站在葉片上', () => {
  const l = new LeafLogic(['a'], [1, -1, 1] as Side[], 30, 0.4)
  expect(l.pose('a', 0).out).toBe(0)
  l.jump('a', -1, 1)
  expect(l.pose('a', 1).out).toBe(0)
  const mid = l.pose('a', 1.2)
  expect(mid.x).toBeCloseTo(0)
  expect(mid.out).toBeCloseTo(1)
  expect(l.pose('a', 1.4).out).toBeCloseTo(0)
})
