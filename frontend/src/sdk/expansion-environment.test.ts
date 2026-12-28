import * as THREE from 'three'
import { describe,expect,it } from 'vitest'
import { buildEnvironment,habitatForGame } from './expansion-environment'
import { expansionWorlds } from './expansion-world-designs'
import { buildComposedWorldLayer } from './expansion-world'
import { composedGameplayZoom,ComposedGameplayFraming } from './expansion-visual'

function dispose(root:THREE.Object3D){
 root.traverse(o=>{if(o instanceof THREE.InstancedMesh)o.dispose();if(o instanceof THREE.Mesh){o.geometry.dispose();const m=o.material;if(Array.isArray(m))m.forEach(v=>v.dispose());else m.dispose()}})
}
describe('complete expansion environments and closer framing',()=>{
 const ids=Array.from({length:183},(_,i)=>113+i)
 const bounds=new THREE.Box3(new THREE.Vector3(-9,-.5,-7),new THREE.Vector3(9,3,7))
 const eye=new THREE.Vector3(0,12,22),look=new THREE.Vector3(0,1,0)
 it('has a distinct authored landmark and an environment assignment for each game',()=>{
  expect(new Set(ids.map(habitatForGame)).size).toBe(25)
  for(const id of ids){
   const scene=buildEnvironment(expansionWorlds[id],id,bounds,eye,look)
   expect(scene.instances,String(id)).toBeGreaterThan(60)
   expect(scene.root.children.length).toBeLessThanOrEqual(6)
   for(const m of scene.root.children)expect(m).toBeInstanceOf(THREE.InstancedMesh)
   dispose(scene.root)
  }
 })
 it('keeps the space set just as full with detailed models',()=>{
  for(const id of ids.filter(v=>habitatForGame(v)==='space')){
   const scene=buildEnvironment(expansionWorlds[id],id,bounds,eye,look,true)
   expect(scene.instances,String(id)).toBeGreaterThan(60)
   dispose(scene.root)
  }
 })
 it('copies the exact gameplay perspective and leaves gameplay independent',()=>{
  const field=new THREE.Group()
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(16,1,12));field.add(mesh)
  const layer=buildComposedWorldLayer(expansionWorlds[115],115,field,eye,look)
  const cam=new THREE.PerspectiveCamera(43,16/9,.2,400)
  cam.position.copy(eye);cam.lookAt(look);cam.zoom=1.4;cam.updateProjectionMatrix();cam.updateMatrixWorld(true)
  layer.syncCamera(cam)
  expect(layer.camera.projectionMatrix.elements).toEqual(cam.projectionMatrix.elements)
  expect(layer.camera.matrixWorld.elements).toEqual(cam.matrixWorld.elements)
  expect(field.children).toEqual([mesh])
  expect(layer.root.children[0].children.length).toBe(2)
  dispose(layer.scene);dispose(field)
 })
 it('ignores tagged decor, includes inactive hazard meshes and increases zoom for compact stations',()=>{
  const cam=new THREE.PerspectiveCamera(43,16/9,.2,400);cam.position.set(0,8,22);cam.lookAt(0,0,0)
  const group=new THREE.Group(),m=new THREE.Mesh(new THREE.BoxGeometry(5,2,4))
  group.add(m)
  const ground=new THREE.Mesh(new THREE.BoxGeometry(150,.2,150));ground.userData.cameraDecor=true;group.add(ground)
  expect(composedGameplayZoom(cam,group)).toBeGreaterThan(1.24)
  const f=new ComposedGameplayFraming();f.update(cam,group,.05);expect(cam.zoom).toBeGreaterThan(1.24)
  const hazard=new THREE.Mesh(new THREE.BoxGeometry(30,1,20));hazard.visible=false;group.add(hazard)
  f.update(cam,group,.1);expect(cam.zoom).toBe(1)
  f.reset(cam);expect(cam.zoom).toBe(1);dispose(group)
 })
})
