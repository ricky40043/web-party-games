import { beforeAll, afterAll, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { Box3, BoxGeometry, BufferGeometry, CylinderGeometry, Material, Mesh, Group, PerspectiveCamera, Sprite, Vector3 } from 'three'
import { GameRuntime } from '@/sdk/runtime'
import { RhythmMusic } from '@/sdk/rhythm-music'
import type { PartyCharacter } from '@/sdk/three/characters'
import { loadGame, playableGames } from './registry'

vi.mock('@/sdk/three/character-model', async original => ({
  ...await original<typeof import('@/sdk/three/character-model')>(), loadCharacterModel: () => new Promise(() => {}),
}))

beforeAll(() => {
  setActivePinia(createPinia())
  vi.spyOn(RhythmMusic, 'load').mockResolvedValue(undefined)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function(this: HTMLCanvasElement, kind: string) {
    if (kind !== '2d') return null
    const gradient = () => ({ addColorStop() {} })
    return new Proxy({
      canvas: this, measureText: () => ({ width: Number.NaN }),
      createLinearGradient: gradient, createRadialGradient: gradient, createConicGradient: gradient,
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D
  })
})
afterAll(() => { vi.restoreAllMocks() })

const players = Array.from({length:8}, (_,i) => ({
  id:'p'+i, name:'無敵的大和（狼形態）', color:'red', hex:'#ff0000', emoji:'🐰', character:'bunny', avatar:'',
}))
interface View {
  namePlates: import('@/sdk/three/label-stack').LabelStack
  field: Group
  logic: { crew: string[]; players: Record<string,{x:number;z:number}> }
  update(dt: number, now: number): void
  renderGame(dt: number, now: number): void
  engine: {camera: PerspectiveCamera}
  chars: Map<string, PartyCharacter>
}

// 以實際 sprite 的螢幕投影測量，去掉名牌圓框外側 5 像素透明區。
function check(view: View, phase: string) {
  const camera = view.engine.camera
  camera.updateMatrixWorld()
  const plates = [...view.chars.values()].map(c => {
    const s = c.root.children.find(o => o instanceof Sprite) as Sprite
    expect(c.labelBox()).not.toBeNull()
    const p = s.getWorldPosition(new Vector3()).applyMatrix4(camera.matrixWorldInverse)
    const size = s.getWorldScale(new Vector3())
    const image = s.material.map?.image
    if (!(image instanceof HTMLCanvasElement)) throw new Error("找不到名牌畫布")
    const width = image.width / 2
    const w = size.x * (1 - 10 / width) * camera.projectionMatrix.elements[0] / -p.z
    const h = size.y * 62/72 * camera.projectionMatrix.elements[5] / -p.z
    const {x,y} = p.applyMatrix4(camera.projectionMatrix)
    return {x,y,w,h}
  })
  expect(plates).toHaveLength(8)
  for (const [i,a] of plates.entries()) {
    expect(Math.abs(a.x)+a.w/2, phase+' 左右').toBeLessThan(1)
    expect(Math.abs(a.y)+a.h/2, phase+' 上下').toBeLessThan(1)
    for (const [j,b] of plates.entries()) {
      if (i>=j) continue
      const dx = (a.w+b.w)/2 - Math.abs(a.x-b.x)
      const dy = (a.h+b.h)/2 - Math.abs(a.y-b.y)
      expect(Math.min(dx*960,dy*540), phase+' 名牌 '+(i+1)+'、'+(j+1)).toBeLessThanOrEqual(0)
    }
  }
}

async function inspect(n: number, verify: (view: View) => void) {
  const game = await loadGame(playableGames.find(g=>g.number===n)!.gameId)
  let view!: View
  const frames = new Map<number, FrameRequestCallback>()
  let seq = 0
  const rt = new GameRuntime({
    game:{ ...game, create(ctx) {
      const instance = game.create(ctx)
      instance.loadAssets = undefined
      view = instance as unknown as View
      return instance
    } },
    players, roundId:'crowd', stage:document.createElement('div'), practice:false,
    raf: cb => { frames.set(++seq, cb); return seq }, caf: id => { frames.delete(id) },
    sendToPlayers:()=>{}, onResult:()=>{},
  })
  try {
    await rt.init()
    for(let i=0;i<=50;i++){
      const callbacks = [...frames.values()]
      frames.clear()
      for(const cb of callbacks) cb(100+i*50)
      if(i===0||i===50) check(view,'倒數 '+i)
    }
    rt.start()
    expect(rt.isStarted).toBe(true)
    rt.step(.05)
    check(view,'開局')
    verify(view)
  } finally { rt.destroy() }
}

it.each([79,82,235,243,261])('%i 八人長名在倒數與開局不重疊', n => inspect(n, () => {}))

it('206 雲隊開局七人留足模型寬度且對稱，玩家座標不變', () => inspect(206, view => {
  const { crew, players } = view.logic
  expect(crew).toHaveLength(7)
  const roots = crew.map(id => view.chars.get(id)!.root)
  for (const [i,r] of roots.entries()) {
    const x = players[crew[i]].x
    expect(x).toBeCloseTo((i-3)*.8)
    expect(r.position.x).toBeCloseTo(-roots[6-i].position.x)
    // normalizeCharacterModel 的水平寬度上限為 2.2。
    if(i) expect(r.position.x-roots[i-1].position.x).toBeGreaterThanOrEqual(2.2*r.scale.x)
  }
}))

it('192 兩側貨車不得佔據可走區，交貨時七人同點仍保留八張名牌', () => inspect(192, view => {
  const trucks = view.field.children.filter((o): o is Mesh => o instanceof Mesh &&
    o.geometry instanceof BoxGeometry && o.geometry.parameters.height > .8)
  expect(trucks).toHaveLength(4)
  for(const m of trucks) expect(new Box3().setFromObject(m).max.z).toBeLessThan(-6.5)
  for(const id of view.logic.crew) Object.assign(view.logic.players[id],{x:5,z:4})
  view.renderGame(0,.05)
  view.namePlates.update(view.engine.camera,view.chars,.1)
  check(view,'交貨')
}))

it('208 玩家在椰樹後時樹幹與樹冠透視，離開後恢復', () => inspect(208, view => {
  const trunks = view.field.children.filter((o): o is Mesh => o instanceof Mesh && o.geometry instanceof CylinderGeometry)
  expect(trunks).toHaveLength(6)
  const tree = trunks.find(t => t.position.x>3)!
  const crown = view.field.children.find(o=>o instanceof Group && o.position.x===tree.position.x && o.position.y>2)!
  const parts = [tree, ...crown.children] as Mesh<BufferGeometry,Material>[]
  for(const p of Object.values(view.logic.players)) Object.assign(p,{x:-4,z:4})
  const p = view.logic.players[view.logic.crew[0]]
  for(const dz of [-.4,-2.5]) {
    Object.assign(p,{x:tree.position.x,z:tree.position.z+dz})
    view.renderGame(.05,1)
    for(const m of parts) {
      expect(m.material.transparent).toBe(true)
      expect(m.material.opacity).toBeLessThan(.5)
      expect(m.material.depthWrite).toBe(false)
    }
  }
  Object.assign(p,{x:0,z:4})
  view.renderGame(.05,2)
  for(const m of parts) {
    expect(m.material.opacity).toBe(1)
    expect(m.material.depthWrite).toBe(true)
  }
}))

it('276 拍照前八人從四面跑進中央，長名仍錯開', () => inspect(276, view => {
  // 每幀移動不超過 4.5 單位/秒，逐漸縮到同一個得分區。
  for(let frame=0;frame<=48;frame++){
    const r=3.6-frame*.07
    for(const [i,player] of players.entries()){
      const a=i*Math.PI/4
      Object.assign(view.logic.players[player.id],{x:r*Math.sin(a), z:r*Math.cos(a)})
    }
    view.update(1/60,9+frame/60)
    if(r<=2.35)check(view,'搶拍 '+frame)
  }
}))

it('276 八人互推時交換前後位置，名牌不會單幀跳過一列', () => inspect(276, view => {
  let prev:Vector3[]=[]
  let max=0
  for(let f=-30;f<=60;f++){
    for(const [i,player] of players.entries()){
      const x=(i%4-1.5)*.72
      const z=(i<4?1:-1)*.21*Math.sin(Math.max(0,f)*Math.PI/15+i%4)
      Object.assign(view.logic.players[player.id],{x,z})
    }
    view.update(1/60,8+f/60)
    const camera=view.engine.camera
    camera.updateMatrixWorld()
    const current=players.map(({id})=>{
      const sprite=view.chars.get(id)!.root.children.find(o=>o instanceof Sprite)!
      const p=sprite.getWorldPosition(new Vector3()).project(camera)
      return p.set(p.x*960,p.y*540,0)
    })
    if(f>0)current.forEach((p,i)=>{max=Math.max(max,p.distanceTo(prev[i]))})
    prev=current
  }
  expect(max).toBeLessThan(20)
}))

it('214 從玩家面前的門開始依序打開，不會穿過還關著的門', () => inspect(214, view => {
  const game = view as unknown as { logic: { teams: { count: number }[] }; gates: Mesh[][] }
  for (let count = 0; count <= 4; count++) {
    game.logic.teams[0].count = count
    view.renderGame(0, 1)
    // z 越大越靠近玩家起點
    const near = [...game.gates[0]].sort((a, b) => b.position.z - a.position.z)
    expect(near.map(m => m.position.y < 0)).toEqual([0, 1, 2, 3].map(i => i < count))
  }
}))
