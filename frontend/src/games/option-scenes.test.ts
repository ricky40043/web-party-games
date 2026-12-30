import { expect, it } from 'vitest'
import { Box3, Mesh, Group, type Object3D } from 'three'
import type { GameContext, ResolvedGame } from '@/sdk'
import rush from './210-touchdown-rush'
import crates from './221-acorn-crates'
import wings from './228-tunnel-gliders'
import fence from './225-fence-racket'
import pole from './226-pole-grip'
import pump from './227-rainbow-pump'
import pie from './231-cream-pie-duel'
import train from './238-caboose-clash'

// 使用實際場景與模型配置，不啟動 WebGL 或下載角色。
function scene<T>(game: ResolvedGame, options: Record<string,number>) {
  const players = ['a','b'].map(id => ({id,hex:'#ffffff'}))
  const ctx = {gameId:game.gameId,players,options,random:()=>.5,duration:30,player:()=>players[0]}
  const stage = game.create(ctx as unknown as GameContext) as unknown as T & {
    chars: Map<string,{root:Group}>
    field: Group
    setup():void
    renderGame(dt:number,now:number):void
  }
  Object.assign(stage,{
    snapshot() {},
    character(id:string,parent=stage.field) {
      const root = new Group()
      parent.add(root)
      const actor = {root,gear:new Group(),hold(){},setFacing(){},setRole(){},setAnimation(){},pin(){},stepUp(){}}
      stage.chars.set(id,actor)
      return actor
    },
  })
  stage.setup()
  return stage
}

it.each([450,650,850,1050])('225 預警 %i ms 飛行半程', warningMs => {
  const s = scene<{logic:{shots:object[]}; ballPool:Object3D[]}>(fence,{warningMs})
  s.logic.shots.push({start:0,at:warningMs/1000,x:2,z:0})
  s.renderGame(0,warningMs/2000)
  expect(s.ballPool[0].position.x).toBeCloseTo(1)
})

it.each([10,15,20,25])('226 走完 %i 步在旗桿頂端', goal => {
  const s = scene<{logic:{players:Record<string,{score:number}>}}>(pole,{goal})
  s.logic.players.a.score = goal
  s.renderGame(0,1)
  expect(s.chars.get('a')!.root.position.y).toBeCloseTo(7.6)
})

it.each([9,12,15,18])('227 澆 %i 次完全盛開', goal => {
  const s = scene<{logic:{players:Record<string,{score:number}>}; rigs:Map<string,{stem:Object3D}>}>(pump,{goal})
  s.logic.players.a.score = goal
  s.renderGame(0,1)
  expect(s.rigs.get('a')!.stem.scale.y).toBeCloseTo(1)
})

it.each([1,2,3,4])('231 托盤能顯示 %i 個派', ammoCapacity => {
  const s = scene<{trays:Map<string,Group>}>(pie,{ammoCapacity})
  expect(s.trays.get('a')!.children).toHaveLength(ammoCapacity)
})

it.each([2,3,4,5])('238 車尾模型對齊第 %i 節判定', startingHealth => {
  const s = scene<{trains:Map<string,{cars:Object3D[]}>}>(train,{startingHealth})
  const cars = s.trains.get('a')!.cars
  expect(cars).toHaveLength(startingHealth)
  expect(cars[startingHealth-1].position.z).toBeCloseTo(-.55-(startingHealth-1)*.4)
})

function bounds(field:Group,color:number) {
  const mesh = field.children.find(m => m instanceof Mesh && m.material.color.getHex()===color)!
  return new Box3().setFromObject(mesh)
}

it('210 黃區起點就是達陣線', () => {
  const s = scene(rush,{})
  expect(bounds(s.field,0xf0c866).max.z).toBeCloseTo(-5.6)
})

it('221 雙方交箱區自 4.6 起且覆蓋整段可移動範圍', () => {
  const s = scene(crates,{})
  const red = bounds(s.field,0xd98979), blue = bounds(s.field,0x80b8d8)
  expect(red.max.x).toBeCloseTo(-4.6)
  expect(blue.min.x).toBeCloseTo(4.6)
  for (const b of [red,blue]) {
    expect(b.max.z).toBeGreaterThanOrEqual(5.8)
    expect(b.min.z).toBeLessThanOrEqual(-5.8)
  }
})

it('228 所有飛翼與障礙同時到達碰撞平面', () => {
  const s = scene<{logic:{hazards:{at:number}[]}; hazards:Group[]}>(wings,{})
  s.renderGame(0,s.logic.hazards[0].at)
  for (const c of s.chars.values()) expect(c.root.position.z).toBeCloseTo(s.hazards[0].position.z)
})
