import { expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { MashSprintLogic } from './001-mash-sprint/logic'
import { QuickFishingLogic } from './002-quick-fishing/logic'
import { MiningLogic, generateVein } from './003-mining-race/logic'
import { PowerLogic, TAU } from './006-power-generator/logic'
import { TowerStackLogic } from './016-tower-stack/logic'
import { MemoryLightsLogic } from './025-memory-lights/logic'
import { WhackMoleLogic, makeMoles } from './027-whack-mole/logic'
import { DartThrowLogic } from './029-dart-throw/logic'
import { FireworkLogic, makeShots } from './030-firework/logic'
import { HotPotatoLogic } from './032-hot-potato/logic'
import { FruitLogic } from './044-fruit-slice/logic'
import { RotateLogic } from './053-rotate-fit/logic'
import { ColorDominationLogic, boardSize, makeStars } from './055-color-domination/logic'

it.each([2,3,4,5,6,7,8])('%i 人只用觸控輸入，兩端設定都有完整名單與有效分數', n => {
  const ids = Array.from({length:n},(_,i)=>'p'+i)
  const rng = seededRandom('touch'+n)
  for (const high of [false,true]) {
    const race = new MashSprintLogic(ids,20,high?120:60)
    const fish = new QuickFishingLogic(ids,50,rng,high?5:1,high?1500:750)
    const mine = new MiningLogic(ids,20,generateVein(rng,high?600:100))
    const crank = new PowerLogic(ids,20,high?15:5)
    const tower = new TowerStackLogic(ids,40,0,high?12:3)
    const lights = new MemoryLightsLogic(ids,rng,high?5:2)
    const mole = new WhackMoleLogic(ids,30,makeMoles(rng,30,high?1.2:.6))
    const dart = new DartThrowLogic(ids,35,rng,high?5:2)
    const fire = new FireworkLogic(ids,makeShots(rng,high?5:1),30)
    const potato = new HotPotatoLogic(ids,100000,rng,high?1.5:.5)
    const fruit = new FruitLogic(ids,rng,30,high?10:0)
    const rotate = new RotateLogic(ids,rng,60,high?5:1)
    const {cols,rows} = boardSize(n)
    const board = new ColorDominationLogic(ids,cols,rows,40,makeStars(rng,40,cols*rows,high?6:2))
    fish.start(0)
    fish.tick(fish.waits[0],10000)
    crank.begin(0)
    lights.startRound()
    lights.openInput()
    rotate.begin(0,0)
    potato.begin(0)
    expect(potato.press(potato.holder!,1000)).not.toBeNull()
    for (const [i,id] of ids.entries()) {
      expect(race.press(id,1000,1)).toBe(true)
      fish.press(id,10500)
      expect(mine.hit(id,'L',1000,1)).not.toBeNull()
      expect(crank.crank(id,TAU,1000,1)).toBeCloseTo(high?15:5)
      expect(tower.press(id,.2,.2)).not.toBeNull()
      for (const color of lights.seq) lights.press(id,color,1)
      const m = mole.moles[0]
      mole.whack(id,m.hole,m.start+.1)
      expect(dart.press(id,1000,1)).toBe(true)
      expect(dart.release(id,2000,2)).not.toBeNull()
      for (const shot of fire.shots) fire.press(id,shot.apex,shot.apex)
      fruit.penDown(id,{x:.2,y:.2},1000,1)
      expect(fruit.swipe(id,{x:.8,y:.8},true,1050,1.05).blade).toBe(true)
      rotate.tap(id,0,1000,1)
      board.tap(id,i,1000,1,1)
    }
    fish.tick(fish.waits[0]+2,12000)
    expect(lights.roundSettled()).toBe(true)
    for (const id of ids) {
      expect(fish.scores()[id]).toBeCloseTo(4.995)
      expect(board.count(id)).toBe(1)
      expect(fire.scores()[id]).toBe(fire.shots.length*100)
    }
    for (const game of [race,fish,mine,crank,tower,lights,mole,dart,fire,potato,fruit,rotate,board]) {
      const scores = game.scores()
      expect(Object.keys(scores).sort()).toEqual(ids)
      expect(Object.values(scores).every(Number.isFinite)).toBe(true)
    }
  }
})

it.each([70,85,100,120])('032 引信比例 %i%% 影響實際截止時間', percent => {
  const g = new HotPotatoLogic(['a','b'],100000,()=>.5,percent/100)
  g.begin(0)
  expect(g.fuseAt).toBeCloseTo(11500*percent/100)
  expect(g.press(g.holder!,g.fuseAt)).toBeNull()
})
