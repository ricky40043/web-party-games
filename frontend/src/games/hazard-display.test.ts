import { expect, it } from 'vitest'
import { Logic as Storm } from './206-storm-skate/logic'
import { Logic as Coconut } from './208-coconut-barrel/logic'
import { Logic as Dungeon } from './212-sync-dungeon/logic'
import { Logic as Ship } from './288-spike-drop-ship/logic'

const ids = ['a','b']
const rng = () => .5

it('206 手機剩餘路程與電視終點一致', () => {
  for (const distance of [60,80,100,120]) {
    const g = new Storm(ids,rng,30,distance)
    g.distance = 25.1
    expect(g.remainingDistance).toBe(distance - 25)
  }
})

it('208 落果進度以實際落地時間為準', () => {
  for (const seconds of [.5,.7,.9,1.1]) {
    const g = new Coconut(ids,rng,30,seconds)
    const q = {start:1,at:1+seconds}
    expect(g.fallProgress(q,1+seconds/2)).toBeCloseTo(.5)
    expect(g.fallProgress(q,q.at)).toBe(1)
  }
})

it('212 火球與壓機只在阻擋踏步時進入路面', () => {
  const g = new Dungeon(ids,rng,30)
  for (const [i,q] of g.obstacles.entries()) {
    for (const fraction of [0,.5,.58,.59,.8,.99]) {
      const now = q.period*fraction
      const y = g.hazardHeight(i,now)
      expect(i%2 ? y>2 : y<0).toBe(g.safe(q.at-1,now))
    }
  }
})

it('288 最短冷卻連續投放，所有有碰撞的尖板都有模型', () => {
  const g = new Ship(ids,rng,30,.9)
  for (let t=0;t<30;t+=.91) expect(g.press(g.solo,t)).toBe(true)
  expect(g.plates.length).toBeGreaterThan(24)
  expect(g.maxPlates).toBeGreaterThanOrEqual(g.plates.length)
})
