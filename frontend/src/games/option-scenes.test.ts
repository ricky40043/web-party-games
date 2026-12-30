import fish from './139-fish-escape'
import river from './255-towed-river'
import photo from './128-photo-scramble'
import speedway from './144-slot-speedway'
import windup from './146-windup-flight'
import cage from './283-three-role-cage'
import claw from './289-carousel-claw'
import cog from './294-cog-secret-turn'
import rapid from './149-rapid-hovercraft'
import xray from './152-xray-boxes'
import canyon from './158-canyon-paths'
import vine from './160-vine-swing'
import hockey from './167-speed-hockey'
import robots from './174-paint-robots'
import pilots from './172-wing-pilots'
import orbit from './204-orbit-five'
import fossil from './256-fossil-drill'
import { draw } from '@/sdk'
import { expect, it, vi } from 'vitest'
import { Box3, Mesh, Group, Vector3, type Object3D } from 'three'
import type { GameContext, ResolvedGame } from '@/sdk'
import suction from './247-suction-darts'
import tank from './197-tank-crossfire'
import axes from './290-axis-track-race'
import storm from './206-storm-skate'
import coconut from './208-coconut-barrel'
import sync from './212-sync-dungeon'
import ship from './288-spike-drop-ship'
import rush from './210-touchdown-rush'
import dungeon from './214-clockwork-duos'
import crates from './221-acorn-crates'
import wings from './228-tunnel-gliders'
import fence from './225-fence-racket'
import pole from './226-pole-grip'
import pump from './227-rainbow-pump'
import pie from './231-cream-pie-duel'
import train from './238-caboose-clash'

// 使用實際場景與模型配置，不啟動 WebGL 或下載角色。
function scene<T>(game: ResolvedGame, options: Record<string,number>, n=2, duration=30) {
  const players = Array.from({length:n},(_,i)=>({id:String.fromCharCode(97+i),hex:'#ffffff'}))
  const ctx = {gameId:game.gameId,players,options,random:()=>.5,duration,player:()=>players[0]}
  const stage = game.create(ctx as unknown as GameContext) as unknown as T & {
    chars: Map<string,{root:Group}>
    field: Group
    setup():void
    renderGame(dt:number,now:number):void
  }
  Object.assign(stage,{
    engine:{canvas:{dataset:{}}},
    snapshot() {},
    character(id:string,parent=stage.field,x=0,y=0,z=0) {
      const root = new Group()
      root.position.set(x,y,z)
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

it.each([6,9,12,15])('214 目標 %i 次時氣球依完成比例變大、升高', pumpGoal => {
  const s = scene<{logic:{teams:{stage:number;count:number}[]}; balloons:Object3D[]}>(dungeon,{pumpGoal})
  const team = s.logic.teams[0]
  team.stage = 3
  for (const count of [0,Math.floor(pumpGoal/2),pumpGoal-1,pumpGoal]) {
    team.count = count
    s.renderGame(0,1)
    expect(s.balloons[0].scale.x).toBeCloseTo(.3+.78*count/pumpGoal)
    expect(s.balloons[0].position.y).toBeCloseTo(1.25+1.08*count/pumpGoal)
  }
})

it('206 手機顯示本局滑板剩餘距離', () => {
  const s = scene<{logic:{solo:string; distance:number}; status:(id:string)=>string}>(storm,{finishDistance:60})
  s.logic.distance = 25.1
  expect(s.status(s.logic.solo)).toContain('35m')
})

it('208 半秒預警在 250 ms 畫出自由落體四分之一高度差', () => {
  const s = scene<{logic:{drops:object[]}; fruit:Object3D[]}>(coconut,{warningMs:500})
  s.logic.drops.push({x:0,z:0,start:0,at:.5})
  s.renderGame(0,.25)
  expect(s.fruit[0].position.y).toBeCloseTo(2.85-2.6/4)
})

it('212 兩邊火球都在危險期間升起', () => {
  const s = scene<{hazards:Object3D[][]}>(sync,{})
  s.renderGame(0,1.2)
  for (const row of s.hazards) expect(row[0].position.y).toBeLessThan(0)
  s.renderGame(0,1.8)
  for (const row of s.hazards) expect(row[0].position.y).toBeGreaterThan(0)
})

it('288 最短冷卻的整局尖板皆有模型', () => {
  const s = scene<{logic:{solo:string; press:(id:string,t:number)=>boolean}; plates:Group[]}>(ship,{dropCooldownMs:900})
  let count = 0
  for (let t=0;t<30;t+=.91) {
    expect(s.logic.press(s.logic.solo,t)).toBe(true)
    count++
  }
  s.renderGame(0,30)
  expect(s.plates.filter(m=>m.visible)).toHaveLength(count)
})

it.each([1,2,3,4])('197 手機生命與坦克開局位置對齊 %i 命', startingHealth => {
  const s = scene<{status:(id:string)=>string; tanks:Map<string,Group>}>(tank,{startingHealth})
  s.renderGame(0,0)
  for (const [id,m] of s.tanks) {
    expect(s.status(id)).toContain(startingHealth+' 命')
    expect(Math.hypot(m.position.x,m.position.z)).toBeCloseTo(5.1)
  }
})

it.each([400,850])('290 兩隊場景的移動危險物與判定同步，暈眩 %i ms', stunMs => {
  const s = scene<{logic:{hazards:(t:number)=>{x:number;z:number}[]}; rigs:{hazards:Object3D[]}[]}>(axes,{stunMs})
  for (const time of [0,1.5,4]) {
    s.renderGame(.05,time)
    for (const rig of s.rigs) {
      expect(rig.hazards.map(({position:{x,z}})=>({x,z}))).toEqual(s.logic.hazards(time))
    }
  }
})

it('247 八人局每人六鏢，所有落空的吸盤都看得見', () => {
  const s = scene<{logic:import('./247-suction-darts/logic').Logic; stuck:Object3D[]}>(suction,{ammoCapacity:6},8)
  const g = s.logic
  g.players[g.solo].x = -4
  for (let i=0;i<6;i++) {
    for (const [j,id] of g.crew.entries()) {
      Object.assign(g.players[id],{x:j-2,z:i-2})
      expect(g.press(id,i)).toBe(true)
    }
    g.step(.05,i+.6)
  }
  expect(g.stuck).toHaveLength(42)
  s.renderGame(0,6)
  expect(s.stuck.filter(m=>m.visible)).toHaveLength(42)
})

it('255 拖曳隊四人合計 12 分，畫面應與正規化結算的 6 分相同', () => {
  const s = scene<{logic:import('./255-towed-river/logic').Logic; extraHud(g:CanvasRenderingContext2D):void}>(river,{},5)
  const g = s.logic
  for (const id of g.crew) g.players[id].score = 3
  expect(g.crew.reduce((sum,id)=>sum+g.scores()[id],0)).toBe(6)
  const line = vi.spyOn(draw,'statusLine').mockImplementation(()=>{})
  try {
    s.extraHud({} as CanvasRenderingContext2D)
    expect(line.mock.calls[0][1]).toContain('拖曳隊 6')
  } finally {
    line.mockRestore()
  }
})

it.each([60,80,100])('139 終點 %i 公尺時，終點線外沒有不會碰到的水雷', finish => {
  const s = scene(fish,{finish})
  const mines = s.field.children.filter(m => m instanceof Mesh && m.material.color.getHex()===0x343d4d)
  const passed = [16,29,43,59,73,88].filter(d=>d<finish).length
  expect(mines).toHaveLength(passed*2)
  for (const m of mines) expect(m.position.z).toBeGreaterThan(-finish*.27)
})

type Hud = {now:number;extraHud(g:unknown):void}
function status(stage: Hud) {
  const line = vi.spyOn(draw,'statusLine').mockImplementation(() => {})
  vi.spyOn(draw,'text').mockImplementation(() => {})
  stage.extraHud({})
  const text = line.mock.calls.map(call => call[1]).join(' ')
  vi.restoreAllMocks()
  return text
}

it.each([
  [photo,{roundCount:3},'/ 3 張'],
  [hockey,{winGoals:5},'先5球勝'],
  [robots,{targetsCount:7},'未染 7'],
  [orbit,{matchSize:3},'≥ 3 消除'],
  [xray,{boxIntervalMs:1750},'/ 18 箱'],
  [xray,{boxIntervalMs:1500},'/ 20 箱'],
] as [ResolvedGame,Record<string,number>,string][])('%# 大螢幕數字跟著本局設定', (game,options,text) => {
  const s = scene<Hud>(game,options)
  s.now = 0
  expect(status(s)).toContain(text)
})

it.each([1,2,3,4])('144 跑完 %i 圈的提示與成績寫同一個圈數', laps => {
  const s = scene<{logic:{players:Record<string,{finishAt:number|null}>};details():Record<string,string>}>(speedway,{laps})
  s.logic.players.a.finishAt = 5
  expect(s.details().a).toBe('完成 '+laps+' 圈')
})

it.each([1000,1250,1500,1750])('152 每 %i ms 換箱，箱子送完就結束，不空等', boxIntervalMs => {
  const s = scene<{now:number;isOver():boolean}>(xray,{boxIntervalMs})
  s.now = Math.min(30,20*boxIntervalMs/1000)-.01
  expect(s.isOver()).toBe(false)
  s.now += .02
  expect(s.isOver()).toBe(true)
})

it.each([6,8,10,12])('146 蓄力 %i 秒，飛最遠的飛機也在結算前落地', windupSeconds => {
  const s = scene<{logic:{players:Record<string,{pairs:number}>;travel(id:string,now:number):number;distance(id:string):number}}>(windup,{windupSeconds},2,22)
  s.logic.players.a.pairs = 100
  expect(s.logic.travel('a',22)).toBe(s.logic.distance('a'))
})

it.each([80,110,140])('149 終點 %i 公尺時，終點線外沒有撞不到的海膽', finish => {
  const s = scene<{logic:{players:Record<string,{distance:number}>;obstacles:{distance:number}[]};rigs:Map<string,{obstacles:Object3D[]}>}>(rapid,{finish})
  s.logic.players.a.distance = finish-1
  s.renderGame(0,1)
  s.rigs.get('a')!.obstacles.forEach((o,i)=>{if(s.logic.obstacles[i].distance>finish)expect(o.visible).toBe(false)})
})

it.each([70,85,100])('172 終點 %i 公尺時，終點線外不畫門', finishDistance => {
  const s = scene<{logic:{planes:{red:{gate:number;z:number}};gates:{z:number}[]};rigs:Map<string,{gate:Object3D}>}>(pilots,{finishDistance})
  s.logic.planes.red.gate = s.logic.gates.findIndex(g=>g.z>finishDistance)
  s.logic.planes.red.z = finishDistance-.1
  s.renderGame(0,1)
  expect(s.rigs.get('red')!.gate.visible).toBe(false)
})

it.each([500,700,800,900,1100])('158、160 恢復 %i ms 期間，角色只往下掉再回來', recoveryMs => {
  for (const [game,rest] of [[canyon,.31],[vine,.52]] as const) {
    const s = scene<{logic:{players:Record<string,{stunUntil:number}>}}>(game,{recoveryMs})
    for (const p of Object.values(s.logic.players)) p.stunUntil = 10+recoveryMs/1000
    const y = [0,.25,.5,.75,.999].map(f=>{s.renderGame(0,10+f*recoveryMs/1000);return s.chars.get('a')!.root.position.y})
    expect(y[0]).toBeCloseTo(rest)
    expect(y[4]).toBeCloseTo(rest,1)
    expect(y[2]).toBeLessThan(y[1])
    expect(y[2]).toBeLessThan(y[3])
    expect(Math.max(...y)).toBeLessThanOrEqual(rest+1e-3)
  }
})

it.each([24,32,40,48])('256 走完 %i 個取樣點才升起化石', sampleCount => {
  const s = scene<{logic:{progress:Record<string,number>};rigs:Map<string,{fossil:Object3D}>;actor():void}>(fossil,{sampleCount})
  s.actor = () => {}
  s.logic.progress.a = sampleCount-1
  s.renderGame(0,1)
  expect(s.rigs.get('a')!.fossil.position.y).toBe(0)
  s.logic.progress.a = sampleCount
  s.renderGame(0,1)
  expect(s.rigs.get('a')!.fossil.position.y).toBeGreaterThan(0)
})

it.each([7,9,11,13])('174 場上 %i 個機器人都有模型', targetsCount => {
  const s = scene<{targets:object[]}>(robots,{targetsCount})
  expect(s.targets).toHaveLength(targetsCount)
})

it.each([450,650,850,1050])('283 按下後吊籠從頂端開始，%i ms 時剛好落地', warningMs => {
  const s = scene<{logic:import('./283-three-role-cage/logic').Logic;cageProp:Group}>(cage,{warningMs},4)
  const l = s.logic, sec = warningMs/1000
  s.renderGame(.016,1)
  const top = s.cageProp.position.y
  expect(l.press(l.crew[2],1)).toBe(true)
  s.renderGame(.016,1.001)
  expect(s.cageProp.position.y).toBeGreaterThan(top*.98)
  s.renderGame(.016,1+sec/2)
  expect(s.cageProp.position.y).toBeCloseTo((top+.07)/2,1)
  s.renderGame(.016,1+sec*.999)
  expect(s.cageProp.position.y).toBeLessThan(.12)
})

it.each([350,450,600,750])('289 按下後吊爪從原高度落下，不會先彈跳，%i ms 落地', dropMs => {
  const s = scene<{logic:import('./289-carousel-claw/logic').Logic;claw:Group}>(claw,{dropMs},4)
  s.renderGame(.016,1)
  const top = s.claw.position.y
  expect(s.logic.press(s.logic.solo,1)).toBe(true)
  s.renderGame(.016,1.001)
  expect(Math.abs(s.claw.position.y-top)).toBeLessThan(.05)
  s.renderGame(.016,1+dropMs/1000*.999)
  expect(s.claw.position.y).toBeLessThan(.05)
})

it.each([0,1,2])('294 轉 %i 格後，停在紅隊那一側的獎勵就是紅隊拿到的', turns => {
  const s = scene<{logic:import('./294-cog-secret-turn/logic').Logic;rewards:Group[]}>(cog,{rounds:7},2)
  const l = s.logic
  l.prizes = [1,3,5,-1]
  for (let i=0;i<turns;i++) expect(l.press(l.members[0][0],1+i)).toBe(true)
  l.step(.1,10)
  expect(l.turn).toBe(turns)
  s.renderGame(.016,10.6)
  s.field.updateMatrixWorld(true)
  const red = s.chars.get(l.members[0][0])!.root.position.x
  const gained = [0,0]
  s.rewards.forEach((g,i) => {
    const x = g.getWorldPosition(new Vector3()).x
    expect(Math.abs(x)).toBeGreaterThan(.5)
    gained[Math.sign(x)===Math.sign(red)?0:1] += l.previousPrizes[i]
  })
  expect(gained).toEqual(l.points)
})
