import * as THREE from 'three'
import { safeGameplayZoom } from './expansion-visual'
import { buildEnvironment } from './expansion-environment'
import { AssetManager } from './three/asset-system'
import type { Part, WorldDesign } from './expansion-world-designs'

export function worldSky(design:WorldDesign){
  return {skyTop:design.skyTop,skyBottom:design.skyBottom,fogColor:design.skyBottom}
}

/** A theme has its own authored composition. Reuse only primitive geometries/materials.
 * Scenery remains outside the gameplay extent; it is never registered with game logic. */
export function buildExpansionWorld(design:WorldDesign, field:THREE.Object3D, eye:THREE.Vector3, look:THREE.Vector3, gameId:string){
  const root=new THREE.Group()
  root.name='scenery:'+design.name
  const bounds=new THREE.Box3()
  field.updateWorldMatrix(true,true)
  for(const child of field.children){
    const b=new THREE.Box3().setFromObject(child)
    // Game 140 has an explicitly decorative 70x70 ocean sheet, not a playable surface.
    if(gameId.startsWith('140-')&&!b.isEmpty()&&b.max.x-b.min.x>65&&b.max.z-b.min.z>65&&b.max.y-b.min.y<.3)continue
    bounds.union(b)
  }
  if(bounds.isEmpty())return {root,update:(_t:number)=>{}}
  const direction=new THREE.Vector3(look.x-eye.x,0,look.z-eye.z)
  if(direction.lengthSq()<.001)direction.set(0,0,-1)
  direction.normalize()
  const right=new THREE.Vector3(-direction.z,0,direction.x)
  let rear=0,width=0
  for(const x of [bounds.min.x,bounds.max.x])for(const z of [bounds.min.z,bounds.max.z]){
    const p=new THREE.Vector3(x-look.x,0,z-look.z)
    rear=Math.max(rear,p.dot(direction));width=Math.max(width,Math.abs(p.dot(right)))
  }
  if(!Number.isFinite(rear+width))return {root,update:(_t:number)=>{}}
  const scale=THREE.MathUtils.clamp((width+5)/8,1.1,3.1)
  // Shape depth and rotation are bounded before placement. Rear clearance prevents
  // overlap with the gameplay world even if the active camera later moves.
  const group=new THREE.Group()
  root.add(group)
  const model=createWorldModel(design)
  // Keep the legacy spatial placement helper available for bounds regression tests.
  group.add(model.group)
  group.scale.setScalar(scale)
  // Local +Z points toward the camera. Compute actual rear clearance with its world AABB.
  group.rotation.y=Math.atan2(-direction.x,-direction.z)
  const localBounds=new THREE.Box3().setFromObject(group)
  let forward=0
  for(const x of [localBounds.min.x,localBounds.max.x])for(const z of [localBounds.min.z,localBounds.max.z])forward=Math.max(forward,-x*direction.x-z*direction.z)
  const depth=rear+forward+1.8
  group.position.copy(look).addScaledVector(direction,depth)
  group.position.y=Math.max(-3.5,Math.min(0,bounds.min.y+.3))
  // Markers are behind all playable geometry. No floor, no invisible colliders.
  return {root,update:model.update}
}

// Build each authored silhouette once. Independent background render pass uses its own
// orthographic camera so wide floors, overhead cameras, or off-screen pooled objects
// cannot push the scenery beyond the playable camera frustum.
function createWorldModel(design:WorldDesign){
  const root=new THREE.Group(),group=new THREE.Group()
  root.name='scenery:'+design.name;root.add(group)
  const geos=new Map<Part[0],THREE.BufferGeometry>()
  const materials=design.colors.map(color=>new THREE.MeshStandardMaterial({color,flatShading:true,roughness:.8}))
  function geometry(kind:Part[0]):THREE.BufferGeometry{
    let g=geos.get(kind)
    if(g)return g
    switch(kind){
      case 'b':g=new THREE.BoxGeometry(1,1,1);break
      case 's':g=new THREE.SphereGeometry(.5,14,10);break
      case 'c':g=new THREE.CylinderGeometry(.5,.5,1,12);break
      case 'n':g=new THREE.ConeGeometry(.5,1,6);break
      case 'r':g=new THREE.TorusGeometry(.43,.07,6,28);break
      case 'o':g=new THREE.IcosahedronGeometry(.5,0);break
      case 'd':g=new THREE.OctahedronGeometry(.5);break
      case 't':g=new THREE.CylinderGeometry(.5,.5,1,3);g.rotateX(Math.PI/2);break
    }
    g.computeBoundingBox()
    const size=g.boundingBox!.getSize(new THREE.Vector3())
    g.scale(1/Math.max(.001,size.x),1/Math.max(.001,size.y),1/Math.max(.001,size.z))
    geos.set(kind,g);return g
  }
  for(const [kind,x,y,z,w,h,d,color,roll=0] of design.parts){
    const m=new THREE.Mesh(geometry(kind),materials[color])
    m.position.set(x,y,z);m.scale.set(w,h,d);m.rotation.z=roll;group.add(m)
  }
  // Deterministic theme-specific little details; these are on the scenery only.
  // No animated cue is linked to any hidden game state.
  const accent=new THREE.Group()
  group.add(accent)
  const glow=new THREE.MeshBasicMaterial({color:design.colors[2]})
  const decorativeLights:THREE.Mesh[]=[]
  if(design.fx!=='none'){
    for(let i=0;i<5;i++){
      const m=new THREE.Mesh(geometry('s'),glow)
      m.position.set((i-2)*2.4,9.6+Math.sin(i*2)*.55,-.8);m.scale.setScalar(.19);accent.add(m);decorativeLights.push(m)
    }
  }else glow.dispose()
  for(const m of materials)if(!group.children.some(o=>o instanceof THREE.Mesh&&o.material===m))m.dispose()
  return {root,group,update(t:number){
    for(let i=0;i<decorativeLights.length;i++){
      decorativeLights[i].position.y=9.6+Math.sin(i*2+t*.9)*.55
      decorativeLights[i].scale.setScalar(.15+.05*(1+Math.sin(t*2+i)))
    }
  }}
}
export function buildWorldLayer(design:WorldDesign){
  const {root,group,update}=createWorldModel(design)
  const scene=new THREE.Scene()
  scene.background=new THREE.Color(design.skyBottom)
  scene.add(root)
  const hemi=new THREE.HemisphereLight(0xfffdf8,0x64748b,1.45)
  const sun=new THREE.DirectionalLight(0xfff1d6,2.15)
  sun.position.set(14,18,16)
  const rim=new THREE.DirectionalLight(0x93c5fd,0.75)
  rim.position.set(-16,10,-14)
  scene.add(hemi,sun,rim)
  const camera=new THREE.OrthographicCamera(-12,12,7,-7,.1,100)
  camera.position.set(0,0,36)
  camera.lookAt(0,0,0)
  // Camera-facing atmospheric sky behind the geometry (clouds, sun halo, horizon haze / stars).
  const gradient=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
    depthWrite:false,depthTest:false,
    uniforms:{top:{value:new THREE.Color(design.skyTop)},bottom:{value:new THREE.Color(design.skyBottom)}},
    vertexShader:'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.999,1.0);}',
    fragmentShader:`
      varying vec2 vUv;
      uniform vec3 top;
      uniform vec3 bottom;
      float h21(vec2 p){p=fract(p*vec2(127.1,311.7));p+=dot(p,p+34.5);return fract(p.x*p.y);}
      float n2(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
        return mix(mix(h21(i),h21(i+vec2(1.,0.)),f.x),mix(h21(i+vec2(0.,1.)),h21(i+vec2(1.,1.)),f.x),f.y);
      }
      float fbm(vec2 p){
        float v=0.0,a=0.5;
        for(int i=0;i<4;i++){v+=a*n2(p);p*=2.05;a*=0.5;}
        return v;
      }
      void main(){
        float y = clamp(vUv.y, 0.0, 1.0);
        vec3 col = mix(bottom, top, pow(y, 0.72));
        float luma = dot(top, vec3(0.299, 0.587, 0.114));
        // 地平線柔霧光
        float haze = exp(-abs(y - 0.34) * 5.2);
        col = mix(col, mix(bottom, vec3(1.0, 0.96, 0.88), 0.26), haze * 0.32);
        // 太陽 / 月光光暈
        float d = distance(vUv, vec2(0.78, 0.80));
        vec3 orb = luma > 0.25 ? vec3(1.0, 0.94, 0.78) : vec3(0.75, 0.86, 1.0);
        col += orb * (exp(-d * 4.5) * 0.22 + exp(-d * 22.0) * 0.42);
        // 雲層或星點
        if (y > 0.35) {
          float c = fbm(vec2(vUv.x * 5.2, y * 4.4) + vec2(2.3, 1.1));
          float band = smoothstep(0.50, 0.78, c) * smoothstep(0.35, 0.55, y);
          if (luma > 0.22) {
            col = mix(col, mix(vec3(0.96, 0.98, 1.0), orb, 0.25), band * 0.44);
          } else {
            float star = step(0.992, h21(floor(vUv * vec2(140.0, 80.0)))) * smoothstep(0.42, 0.72, y);
            col += vec3(0.92, 0.96, 1.0) * star * 0.75;
            col = mix(col, top * 1.4 + vec3(0.06, 0.08, 0.14), band * 0.22);
          }
        }
        gl_FragColor = vec4(col, 1.0);
#include <colorspace_fragment>
      }
    `
  }))
  gradient.frustumCulled=false;gradient.renderOrder=-1000
  scene.add(gradient)
  group.updateMatrixWorld(true)
  const bounds=new THREE.Box3().setFromObject(group)
  const size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3())
  let lastAspect=0
  const resize=(aspect:number)=>{
    if(!Number.isFinite(aspect)||aspect<=0||aspect===lastAspect)return
    lastAspect=aspect
    const halfH=7,halfW=halfH*aspect
    camera.left=-halfW;camera.right=halfW;camera.top=halfH;camera.bottom=-halfH
    camera.updateProjectionMatrix()
    // Deliberately occupy the upper half and both sides of the game image.
    // Full model fits with margins; lower scenery can be occluded by gameplay.
    const scale=Math.min(halfW*1.90/Math.max(.01,size.x),halfH*1.04/Math.max(.01,size.y))
    group.scale.setScalar(scale)
    group.position.set(-center.x*scale,halfH*.32-center.y*scale,-center.z*scale)
    group.updateMatrixWorld(true)
  }
  resize(16/9)
  return {scene,camera,root,resize,update}
}


// The new environment uses the same perspective as the playable camera, as in the
// early scene3d games. Depth remains independent so decorative buildings cannot
// hide players, hazards or information, and the ground cannot change collision.
export function buildComposedWorldLayer(design:WorldDesign,id:number,field:THREE.Object3D,eye:THREE.Vector3,look:THREE.Vector3,hasDressing=false,detailed=false){
  const legacy=buildWorldLayer(design)
  const {scene,root}=legacy
  const model=root.children[0] as THREE.Group
  root.remove(model)
  model.scale.setScalar(1);model.position.set(0,0,0);model.rotation.set(0,0,0)
  model.updateMatrixWorld(true)
  const bounds=new THREE.Box3().setFromObject(field)
  const environment=buildEnvironment(design,id,bounds,eye,look,detailed)
  const content=new THREE.Group()
  root.add(content);content.add(environment.root,model)
  let detailedAssets:AssetManager|null=null
  const hasAnyDetailed=detailed&&(
    environment.treeSpots.length||environment.boulderSpots.length||environment.mountainSpots.length||
    environment.buildingASpots.length||environment.buildingBSpots.length||environment.lampSpots.length||
    environment.pillarSpots.length||environment.torchSpots.length||environment.spaceSpots.length||environment.crowdSpots.length
  )
  if(hasAnyDetailed){
    detailedAssets=new AssetManager('detailed')
    environment.root.add(detailedAssets.root)
    if(environment.treeSpots.length)void detailedAssets.placeModel('nature.tree.oak.01',environment.treeSpots).catch(()=>{})
    if(environment.boulderSpots.length)void detailedAssets.placeModel('nature.rock.boulder.01',environment.boulderSpots).catch(()=>{})
    if(environment.mountainSpots.length)void detailedAssets.placeModel('nature.rock.volcanic_face.01',environment.mountainSpots).catch(()=>{})
    if(environment.buildingASpots.length)void detailedAssets.placeModel('scenery.city.building_a.01',environment.buildingASpots).catch(()=>{})
    if(environment.buildingBSpots.length)void detailedAssets.placeModel('scenery.city.building_b.01',environment.buildingBSpots).catch(()=>{})
    if(environment.lampSpots.length)void detailedAssets.placeModel('scenery.city.lamp.01',environment.lampSpots).catch(()=>{})
    if(environment.pillarSpots.length)void detailedAssets.placeModel('scenery.dungeon.pillar.01',environment.pillarSpots).catch(()=>{})
    if(environment.torchSpots.length)void detailedAssets.placeModel('scenery.dungeon.torch.01',environment.torchSpots).catch(()=>{})
    if(environment.spaceSpots.length)void detailedAssets.placeModel('scenery.space.module_a.01',environment.spaceSpots).catch(()=>{})
    if(environment.crowdSpots.length){
      const roles=['crowd.knight.01','crowd.mage.01','crowd.barbarian.01','crowd.rogue.01'] as const
      const byRole:Record<string,typeof environment.crowdSpots>={'crowd.knight.01':[],'crowd.mage.01':[],'crowd.barbarian.01':[],'crowd.rogue.01':[]}
      environment.crowdSpots.forEach((s,i)=>byRole[roles[i%roles.length]].push(s))
      for(const r of roles)if(byRole[r].length)void detailedAssets.placeModel(r,byRole[r]).catch(()=>{})
    }
  }
  // Distinct per-game landmark integrated on the rear edge of the surrounding set.
  const solid=new THREE.Box3()
  for(const child of model.children){
    if(child instanceof THREE.Mesh)solid.union(new THREE.Box3().setFromObject(child))
    else child.visible=false
  }
  const size=solid.getSize(new THREE.Vector3()),center=solid.getCenter(new THREE.Vector3())
  const width=Math.min(28,environment.span*1.55+4),height=7.5
  const scale=Math.min(width/Math.max(.1,size.x),height/Math.max(.1,size.y))
  model.scale.setScalar(scale)
  model.rotation.y=Math.atan2(-environment.dir.x,-environment.dir.z)
  model.position.copy(look).addScaledVector(environment.dir,environment.rear+3)
  model.position.addScaledVector(environment.right,-center.x*scale)
  model.position.y=environment.base-solid.min.y*scale
  model.visible=!hasDressing
  const camera=new THREE.PerspectiveCamera(43,16/9,.2,400)
  scene.fog=new THREE.Fog(design.skyBottom,60,150)
  return {scene,camera,root,habitat:environment.habitat,instances:environment.instances,
    resize(aspect:number){camera.aspect=aspect;camera.updateProjectionMatrix()},
    syncCamera(source:THREE.PerspectiveCamera){
      camera.copy(source,false);camera.updateMatrixWorld(true)
    },
    update:legacy.update,
    dispose(){detailedAssets?.dispose();detailedAssets=null},
  }
}


// In these games an opaque floor or rear wall covers the independent sky pass.
// Place the themed model in the *actual* world, outside the playable boundary.
// Coordinates are authored from each game's setup/arena extents, not a screen overlay.
type DressingPlacement={front:number;bottom:number;width:number;height:number;depth:number}
export function worldDressingPlacement(id:number,n:number):DressingPlacement|undefined{
  switch(id){
    case 118:return {front:-7.40,bottom:1.25,width:21,height:5.1,depth:.48} // wall-mounted control panels
    case 119:return {front:-(n*2.6+1)/2-.95,bottom:-.32,width:30,height:6.5,depth:4.2}
    case 126:return {front:-6.0,bottom:-.48,width:23,height:5.1,depth:4.3}
    case 140:return {front:-(6.4+n*.36)-1.6,bottom:-1.95,width:22,height:10,depth:5.2} // ship above the water, beyond the island
    case 144:return {front:-11.25,bottom:-.02,width:26,height:5.4,depth:2.6}
    case 167:return {front:-5.55,bottom:-.3,width:20,height:5.1,depth:2.6}
    case 178:return {front:-7.4,bottom:-.3,width:17,height:6.1,depth:4.0}
    case 185:return {front:-7.3,bottom:-.2,width:18,height:5.5,depth:4.0}
    case 255:return {front:-7.8,bottom:-.12,width:16,height:5.5,depth:3.5}
    case 261:return {front:-6.8,bottom:-.2,width:21,height:5.8,depth:4.0}
    case 274:return {front:-7.3,bottom:-.15,width:20,height:6.2,depth:3.8}
    case 290:return {front:-6.45,bottom:-.18,width:24,height:6.8,depth:3.5}
    default:return undefined
  }
}
export function buildWorldDressing(design:WorldDesign,id:number,players:number){
  const placement=worldDressingPlacement(id,players)
  if(!placement)return undefined
  const {root,group}=createWorldModel(design)
  root.name='world-dressing:'+design.name
  // Ambient light dots belong to the independent background, not the scenery props.
  // Fit the actual solid geometry rather than allowing these dots to inflate the bounds.
  const bounds=new THREE.Box3()
  for(const child of group.children){
    if(child instanceof THREE.Mesh)bounds.union(new THREE.Box3().setFromObject(child))
    else child.visible=false
  }
  const size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3())
  const sx=placement.width/Math.max(.01,size.x),sy=placement.height/Math.max(.01,size.y),sz=placement.depth/Math.max(.01,size.z)
  group.scale.set(sx,sy,sz)
  group.position.set(-center.x*sx,placement.bottom-bounds.min.y*sy,placement.front-bounds.max.z*sz)
  group.updateMatrixWorld(true)
  return root
}

/** Try a gentler angle only when the conservative full field fits, otherwise
 * retain the original camera. Precision and long-track games opt out entirely. */
export function improveWorldCamera(design:WorldDesign,camera:THREE.PerspectiveCamera,field:THREE.Object3D,position:THREE.Vector3,look:THREE.Vector3){
  if(design.camera!=='gentle')return false
  const bounds=new THREE.Box3().setFromObject(field)
  const probe=camera.clone()
  const offset=position.clone().sub(look)
  if(offset.y<3)return false
  const target=offset.clone();target.y*=.86;target.setLength(offset.length()*.98);target.add(look)
  probe.position.copy(target);probe.lookAt(look);probe.updateProjectionMatrix()
  if(safeGameplayZoom(probe,bounds)<1.035)return false
  position.copy(target)
  return true
}

interface AvatarState {position:THREE.Vector3;anim:string;visible:boolean;at:number;travel:number}
type Avatar={root:THREE.Object3D;currentAnim:string}
type Particles={spawnSparks(x:number,y:number,z:number,color:number,count?:number):void;spawnDust(x:number,y:number,z:number,count?:number):void;spawnConfetti(x:number,y:number,z:number,count?:number):void}
export class WorldFeedback {
  private previous=new Map<string,AvatarState>()
  private point=new THREE.Vector3()
  constructor(private design:WorldDesign){}
  update(now:number,chars:ReadonlyMap<string,Avatar>,particles:Particles){
    const fx=this.design.fx
    if(fx==='none')return
    for(const [id,avatar] of chars){
      avatar.root.getWorldPosition(this.point)
      const pos=this.point
      if(!Number.isFinite(pos.x+pos.y+pos.z))continue
      let visible=true
      for(let node:THREE.Object3D|null=avatar.root;node;node=node.parent)if(!node.visible){visible=false;break}
      const anim=avatar.currentAnim
      const old=this.previous.get(id)
      if(!old){this.previous.set(id,{position:pos.clone(),anim,visible,at:now,travel:0});continue}
      const distance=old.position.distanceTo(pos)
      const elapsed=now-old.at
      if(old.visible&&visible&&distance<2.5)old.travel+=distance;else old.travel=0
      // Event cues follow the avatar's actual rendered animation, never controller input
      // or a prediction. Rate-limit per player; do not sparkle for idle or hidden answers.
      if(visible&&elapsed>=.18){
        const changed=old.anim!==anim
        const transition=changed&&(anim==='hit'||anim==='fall'||anim==='victory'||anim==='attack'||anim==='swing'||anim==='jump')
        const moving=old.visible&&old.travel>.22&&distance<2.5&&(anim==='run'||anim==='jump')&&(fx==='dust'||fx==='water'||fx==='snow'||fx==='air')
        if(transition||moving){
          const color=fx==='water'?0x8eddf4:fx==='snow'?0xe6f8ff:fx==='impact'?0xffb464:fx==='energy'?0x79e2ed:fx==='air'?0xe0f2fe:this.design.colors[2]
          if(anim==='victory'&&changed){particles.spawnConfetti(pos.x,pos.y+1.25,pos.z,12)}
          else if(fx==='dust'&&moving){particles.spawnDust(pos.x,pos.y+.05,pos.z,2)}
          else if(transition){particles.spawnSparks(pos.x,pos.y+.6,pos.z,color,anim==='hit'||anim==='fall'?7:4)}
          else if(moving){particles.spawnSparks(pos.x,pos.y+.08,pos.z,color,2)}
          old.at=now;old.travel=0
        }
      }
      old.position.copy(pos);old.anim=anim;old.visible=visible
    }
  }
}
