import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { buildVisualBackdrop, ComposedGameplayFraming, FieldFraming, fieldExtent, fitExtent, GameplayFraming, safeGameplayZoom, visualTheme } from './expansion-visual'

function camera(){
  const c=new THREE.PerspectiveCamera(43,16/9,.2,400)
  c.position.set(0,9,24);c.lookAt(0,0,0);c.updateMatrixWorld(true)
  return c
}
describe('expansion visual framing',()=>{
  it('magnifies compact scenes by at most 24 percent',()=>{
    const c=camera(),bounds=new THREE.Box3(new THREE.Vector3(-2,-.3,-2),new THREE.Vector3(2,1,2))
    expect(safeGameplayZoom(c,bounds)).toBeCloseTo(1.24)
    c.zoom=1.12;c.updateProjectionMatrix()
    expect(safeGameplayZoom(c,bounds)).toBeCloseTo(1.24)
  })
  it('preserves original framing for wide, empty and behind-camera scenes',()=>{
    const c=camera()
    expect(safeGameplayZoom(c,new THREE.Box3(new THREE.Vector3(-80,-1,-80),new THREE.Vector3(80,4,80)))).toBe(1)
    expect(safeGameplayZoom(c,new THREE.Box3())).toBe(1)
    expect(safeGameplayZoom(c,new THREE.Box3(new THREE.Vector3(-1,9,25),new THREE.Vector3(1,10,30)))).toBe(1)
  })
  it('smoothly zooms in, backs off immediately and resets for podium',()=>{
    const c=camera(),field=new THREE.Group(),mesh=new THREE.Mesh(new THREE.BoxGeometry(3,2,3))
    field.add(mesh)
    const framing=new GameplayFraming()
    framing.update(c,field,.05)
    expect(c.zoom).toBeGreaterThan(1);expect(c.zoom).toBeLessThan(1.1)
    mesh.scale.setScalar(30);framing.update(c,field,.05)
    expect(c.zoom).toBe(1)
    mesh.scale.setScalar(1);framing.update(c,field,.05);framing.reset(c)
    expect(c.zoom).toBe(1)
    mesh.geometry.dispose();(mesh.material as THREE.Material).dispose()
  })
  it('selects distinct themes and places decor behind the gameplay extent',()=>{
    expect(visualTheme('295-waterway-scooters','河道重艇金幣競爭')).toBe('water')
    expect(visualTheme('286-lava-block-path','熔岩拼橋選塊')).toBe('volcano')
    expect(visualTheme('160-vine-swing','叢林藤蔓飛躍')).toBe('forest')
    expect(visualTheme('113-tower-smash','積木塔粉碎賽')).toBe('workshop')
    const field=new THREE.Group(),mesh=new THREE.Mesh(new THREE.BoxGeometry(10,1,10))
    field.add(mesh)
    const decor=buildVisualBackdrop('forest',field,new THREE.Vector3(0,15,24),new THREE.Vector3())
    expect(decor.root.children.length).toBeGreaterThan(10)
    expect(new THREE.Box3().setFromObject(decor.root).max.z).toBeLessThan(-5)
    decor.update(5)
    expect(new THREE.Box3().setFromObject(decor.root).max.z).toBeLessThan(-5)
    expect(field.children).toHaveLength(1)
    decor.root.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();(o.material as THREE.Material).dispose()}})
    mesh.geometry.dispose();(mesh.material as THREE.Material).dispose()
  })
})

describe('field framing',()=>{
  const cam=()=>{const c=new THREE.PerspectiveCamera(43,16/9,.1,300);c.position.set(0,20,20);c.lookAt(0,0,0);c.updateMatrixWorld(true);return c}
  const board=(w:number,z:number)=>{const g=new THREE.Group(),m=new THREE.Mesh(new THREE.BoxGeometry(w,.4,4),new THREE.MeshBasicMaterial());m.position.z=z;g.add(m);return g}
  const screenY=(c:THREE.PerspectiveCamera,z:number)=>new THREE.Vector3(0,0,z).project(c).y
  it('keeps an off-centre board inside the room between the title and the scores',()=>{
    for(const [w,z] of [[6,-7],[6,7],[24,-5],[24,6]]){
      const c=cam(),f=new FieldFraming();f.update(c,board(w,z),.1)
      expect(c.zoom).toBeGreaterThanOrEqual(1)
      // No view offset means the original framing was kept: only its own ±.82 margin applies.
      if(!c.view){expect(Math.abs(screenY(c,z+2))).toBeLessThan(.86);expect(Math.abs(screenY(c,z-2))).toBeLessThan(.86);continue}
      expect(screenY(c,z+2)).toBeGreaterThan(-.76);expect(screenY(c,z-2)).toBeLessThan(.86)
      expect(new THREE.Vector3(w/2,0,z+2).project(c).x).toBeLessThan(.97)
    }
  })
  it('leaves a close-up shot alone and returns to the same framing',()=>{
    const c=cam(),g=board(6,-9),f=new FieldFraming(),rest=c.position.clone();f.update(c,g,.05,[],rest);const wide=c.zoom;expect(c.view).not.toBeNull()
    c.position.set(0,4,9);f.update(c,g,.05,[],rest);expect(c.zoom).toBe(1);expect(c.view).toBeNull()
    c.position.copy(rest);f.update(c,g,.05,[],rest);expect(c.zoom).toBeCloseTo(wide,2)
  })
  it('never shows the board smaller than the original framing did',()=>{
    for(const [w,z] of [[6,-7],[10,0],[18,3],[24,6],[34,0]]){
      const g=board(w,z),was=cam(),now=cam(),a=new ComposedGameplayFraming(),b=new FieldFraming()
      const who=new THREE.Group();who.position.set(w/2,0,z);g.add(who)
      for(let i=0;i<30;i++){a.update(was,g,.05);b.update(now,g,.05,[who])}
      expect(now.zoom).toBeGreaterThanOrEqual(was.zoom-.01)
    }
  })
  it('is as close as the original framing again soon after something flew past',()=>{
    const was=cam(),now=cam(),g=board(14,-9),a=new ComposedGameplayFraming(),b=new FieldFraming()
    const step=(n:number)=>{for(let i=0;i<n;i++){a.update(was,g,.05);b.update(now,g,.05)}}
    step(40);expect(now.view).not.toBeNull()
    const ball=new THREE.Mesh(new THREE.BoxGeometry(1,1,1));ball.position.set(15,0,0);g.add(ball);step(10)
    g.remove(ball);step(50)
    expect(now.zoom).toBeGreaterThanOrEqual(was.zoom-.02)
  })
  it('moves in when something parked far away was holding the original framing back',()=>{
    const c=cam(),g=board(10,0),f=new FieldFraming();for(let i=0;i<10;i++)f.update(c,g,.05)
    const parked=new THREE.Mesh(new THREE.BoxGeometry(1,1,1));parked.position.x=90;g.add(parked)
    for(let i=0;i<60;i++)f.update(c,g,.05)
    expect(c.zoom).toBeGreaterThan(1.5)
  })
  it('never crops a board that already fills the picture',()=>{
    expect(fitExtent({x0:-1.3,x1:1.3,y0:-1.2,y1:1.2}).zoom).toBe(1)
    expect(fitExtent({x0:-.6,x1:.6,y0:-.8,y1:2.5}).shift).toBeLessThan(.1)
  })
  it('ignores hidden and parked meshes but follows the players',()=>{
    const c=cam(),g=board(6,0),base=fieldExtent(c,g)!
    const hidden=new THREE.Mesh(new THREE.BoxGeometry(30,1,1));hidden.visible=false;g.add(hidden)
    const parked=new THREE.Mesh(new THREE.BoxGeometry(1,1,1));parked.position.y=90;g.add(parked)
    expect(fieldExtent(c,g)).toEqual(base)
    const who=new THREE.Group();who.position.set(9,0,0);g.add(who)
    expect(fieldExtent(c,g,[who])!.x1).toBeGreaterThan(base.x1)
  })
  it('opens within a second and closes in slowly',()=>{
    const c=cam(),g=board(6,9),f=new FieldFraming();for(let i=0;i<10;i++)f.update(c,g,.05)
    const near=c.zoom;expect(c.view).not.toBeNull();const ball=new THREE.Mesh(new THREE.BoxGeometry(1,1,1));ball.position.set(14,0,0);g.add(ball)
    for(let i=0;i<20;i++)f.update(c,g,.05)
    const far=c.zoom;expect(far).toBeLessThan(near)
    g.remove(ball);for(let i=0;i<20;i++)f.update(c,g,.05)
    expect(c.zoom-far).toBeLessThan((near-far)*.2)
    f.reset(c);expect(c.zoom).toBe(1);expect(c.view).toBeNull()
  })
})
