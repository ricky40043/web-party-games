import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { expansionWorlds, worldForGame } from './expansion-world-designs'
import { buildExpansionWorld, buildWorldDressing, worldDressingPlacement, buildWorldLayer, improveWorldCamera, WorldFeedback } from './expansion-world'

function dispose(root:THREE.Object3D){
  root.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();const m=o.material;if(Array.isArray(m))m.forEach(x=>x.dispose());else m.dispose()}})
}
describe('expansion visual worlds 113–295',()=>{
  const ids=Array.from({length:183},(_,i)=>113+i)
  it('covers exactly 183 ids and distinct names and geometric arrangements, ignoring all color choices',()=>{
    expect(Object.keys(expansionWorlds).map(Number).sort((a,b)=>a-b)).toEqual(ids)
    expect(new Set(ids.map(id=>expansionWorlds[id].name)).size).toBe(183)
    expect(new Set(ids.map(id=>JSON.stringify(expansionWorlds[id].parts.map(p=>[...p.slice(0,7),p[8]??0])))).size).toBe(183)
    for(const id of ids){
      expect(worldForGame(id+'-test')).toBe(expansionWorlds[id])
      expect(expansionWorlds[id].parts.length).toBeGreaterThanOrEqual(7)
      for(const p of expansionWorlds[id].parts)expect(p.slice(1,7).every(Number.isFinite)).toBe(true)
    }
    expect(worldForGame('112-previous')).toBeUndefined()
    expect(worldForGame('296-next')).toBeUndefined()
  })
  it('builds all 183 compositions behind gameplay, with finite bounds and without adding colliders',()=>{
    const field=new THREE.Group(),surface=new THREE.Mesh(new THREE.BoxGeometry(20,.5,12),new THREE.MeshBasicMaterial())
    field.add(surface)
    for(const id of ids){
      const design=expansionWorlds[id]
      const result=buildExpansionWorld(design,field,new THREE.Vector3(0,16,25),new THREE.Vector3(0,1,0),id+'-test')
      result.update(2)
      const bounds=new THREE.Box3().setFromObject(result.root)
      expect(bounds.isEmpty(),String(id)).toBe(false)
      expect(bounds.max.z,String(id)).toBeLessThan(-6)
      expect(Number.isFinite(bounds.min.x+bounds.max.y+bounds.max.z),String(id)).toBe(true)
      expect(result.root.name).toBe('scenery:'+design.name)
      expect(field.children).toHaveLength(1)
      dispose(result.root)
    }
    dispose(field)
  })
  it('keeps all 183 independent 3D backdrops inside the background camera at different screen ratios',()=>{
    const point=new THREE.Vector3()
    for(const id of ids){
      const layer=buildWorldLayer(expansionWorlds[id])
      for(const aspect of [16/9,4/3,21/9]){
        layer.resize(aspect);layer.camera.updateMatrixWorld(true);layer.root.updateMatrixWorld(true)
        const b=new THREE.Box3().setFromObject(layer.root)
        expect(b.isEmpty(),String(id)).toBe(false)
        for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z]){
          point.set(x,y,z).project(layer.camera)
          expect(Math.abs(point.x),String(id)).toBeLessThan(1)
          expect(Math.abs(point.y),String(id)).toBeLessThan(1)
          expect(Math.abs(point.z),String(id)).toBeLessThan(1)
        }
        expect(b.max.y/7,String(id)).toBeGreaterThan(.5)
        expect((b.max.y-b.min.y)/14,String(id)).toBeGreaterThan(.2)
      }
      dispose(layer.scene)
    }
  })
  it('places only the 12 affected themes beyond their authored playfield edge',()=>{
    const affected=[118,119,126,140,144,167,178,185,255,261,274,290]
    expect(ids.filter(id=>worldDressingPlacement(id,2)!==undefined)).toEqual(affected)
    for(const id of affected)for(const n of [2,3,8]){
      const p=worldDressingPlacement(id,n)!
      const root=buildWorldDressing(expansionWorlds[id],id,n)!
      root.updateMatrixWorld(true)
      const b=new THREE.Box3()
      root.traverse(o=>{if(o instanceof THREE.Mesh&&o.parent?.visible)b.union(new THREE.Box3().setFromObject(o))})
      expect(b.isEmpty()).toBe(false)
      expect(b.max.z).toBeCloseTo(p.front,3)
      expect(b.min.y).toBeCloseTo(p.bottom,3)
      expect(b.max.y-b.min.y).toBeCloseTo(p.height,3)
      dispose(root)
    }
  })
  it('excludes only the known decorative ocean sheet for 140',()=>{
    const field=new THREE.Group()
    const ocean=new THREE.Mesh(new THREE.BoxGeometry(70,.22,70));ocean.position.y=-2.1;field.add(ocean)
    field.add(new THREE.Mesh(new THREE.BoxGeometry(12,.8,12)))
    const r=buildExpansionWorld(expansionWorlds[140],field,new THREE.Vector3(0,16,25),new THREE.Vector3(),'140-tilting-island')
    const b=new THREE.Box3().setFromObject(r.root)
    expect(b.max.z).toBeLessThan(-6)
    expect(b.max.z).toBeGreaterThan(-35)
    dispose(r.root);dispose(field)
  })
  it('keeps the deliberately fixed camera for precision and stealth games',()=>{
    const field=new THREE.Group(),camera=new THREE.PerspectiveCamera(43,16/9,.2,400)
    const pos=new THREE.Vector3(0,23,23),look=new THREE.Vector3()
    for(const id of [136,148,159,168,187,188,201,207,218,221,234,235,246,260,273,277,282,284,287,294]){
      expect(improveWorldCamera(expansionWorlds[id],camera,field,pos,look)).toBe(false)
      expect(pos.toArray()).toEqual([0,23,23])
    }
  })
  it('does not emit cues in memory or stealth games and respects actual visible movement',()=>{
    const particles={spawnDust:vi.fn(),spawnSparks:vi.fn(),spawnConfetti:vi.fn()}
    const parent=new THREE.Group(),root=new THREE.Group();parent.add(root)
    const avatar={root,currentAnim:'idle'},chars=new Map([['p',avatar]])
    const hidden=new WorldFeedback(expansionWorlds[159])
    hidden.update(0,chars,particles);avatar.currentAnim='hit';hidden.update(.3,chars,particles)
    expect(particles.spawnSparks).not.toHaveBeenCalled()
    const fx=new WorldFeedback(expansionWorlds[176])
    avatar.currentAnim='run';fx.update(0,chars,particles)
    for(let i=1;i<=12;i++){root.position.x=i*.05;fx.update(i*.02,chars,particles)}
    expect(particles.spawnDust).toHaveBeenCalledTimes(1)
    parent.visible=false;avatar.currentAnim='hit';fx.update(.6,chars,particles)
    expect(particles.spawnSparks).not.toHaveBeenCalled()
  })
})
