import {describe,it,expect} from 'vitest'
import * as THREE from 'three'
import {HERO_HEIGHT,HERO_Z,laundrySlot,laundryCamera} from './stage-layout'
describe('296 hero stage composition',()=>{
 it('enlarges the 3.4-unit original hero by 40%',()=>expect(HERO_HEIGHT/3.4).toBeCloseTo(1.4))
 for(let n=1;n<=8;n++)it('keeps '+n+' slots clear of the hero and inside the 16:9 frame',()=>{
  const c=laundryCamera(n),cam=new THREE.PerspectiveCamera(c.fov,16/9,.2,100)
  cam.position.set(0,c.y,c.z);cam.lookAt(0,c.targetY,-.2);cam.updateMatrixWorld()
  const seen=new Set<number>()
  for(let i=0;i<n;i++){
   const p=laundrySlot(i,n);expect(Math.abs(p.x)).toBeGreaterThan(2.5);expect(seen.has(p.x)).toBe(false);seen.add(p.x)
   for(const x of [p.x-.55,p.x+.55])for(const y of [0,2.7]){
    const v=new THREE.Vector3(x,y,p.z).project(cam);expect(Math.abs(v.x)).toBeLessThan(.98);expect(Math.abs(v.y)).toBeLessThan(.95)
   }
  }
  expect(new THREE.Vector3(0,HERO_HEIGHT,HERO_Z).project(cam).y).toBeLessThan(.8)
 })
})
