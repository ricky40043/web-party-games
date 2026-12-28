import * as THREE from 'three'
import type { WorldDesign } from './expansion-world-designs'
import { createSurfaceTexture, type SurfacePattern } from './three/procedural-textures'

// Each game keeps its own hand-authored landmark; environment families define its setting.
const families={
 forest:[117,131,143,160,164,199,226,248],
 orchard:[133,142,176,182,184,221,227,229],
 snow:[126,129,151,162,209,219,242,264,266],
 desert:[114,137,200,262],
 canyon:[158,171,254,261,268],
 sea:[120,122,125,139,140,154,170,185,208,269],
 port:[149,156,190,255,274,281,283,295],
 river:[165,181,233,253],
 aquarium:[183,186],
 lava:[159,212,271,272,286,291],
 space:[163,177,204,205,285],
 sky:[132,172,175,188,244,257,258,259,267,288],
 factory:[113,118,121,130,141,155,173,180,197,198,214,224,245,263,275,279,294],
 laboratory:[152,168,187,216,247,249,278,282],
 toys:[116,147,166,179,203,217,220,230,289,292],
 kitchen:[115,145,178,231,236,250,252,265,293],
 street:[119,128,134,138,150,153,174,206,215,239,243,251,280],
 sports:[123,144,167,194,195,201,202,210,225,270,290],
 manor:[127,136,148,207,232,234,287],
 temple:[161,193,211,240,241],
 cave:[228,235,246,260],
 theater:[124,135,157,218,276,284],
 gallery:[169,189,191,196,213,222,256,273],
 transport:[146,192,238,277],
 market:[223,237],
}
type Habitat=keyof typeof families
export function habitatForGame(id:number):Habitat {
 for(const [name,ids] of Object.entries(families))if(ids.includes(id))return name as Habitat
 throw new Error('Missing environment '+id)
}
const rooms=new Set<Habitat>(['factory','laboratory','toys','kitchen','sports','manor','theater','gallery','transport','aquarium','cave'])
const water=new Set<Habitat>(['sea','port','river'])
type Shape='box'|'ball'|'cone'|'cylinder'|'rock'
type Part={shape:Shape;color:number;x:number;y:number;z:number;w:number;h:number;d:number;rot:number;terrain:boolean}
export interface DetailedEnvSpot{x:number;y:number;z:number;height:number;rotationY:number;tint?:number;emissive?:number;emissiveIntensity?:number}
export function buildEnvironment(design:WorldDesign,id:number,bounds:THREE.Box3,eye:THREE.Vector3,look:THREE.Vector3,detailed=false){
 const habitat=habitatForGame(id),root=new THREE.Group()
 root.name='environment:'+design.name
 const treeSpots:DetailedEnvSpot[]=[]
 const boulderSpots:DetailedEnvSpot[]=[]
 const mountainSpots:DetailedEnvSpot[]=[]
 const buildingASpots:DetailedEnvSpot[]=[]
 const buildingBSpots:DetailedEnvSpot[]=[]
 const lampSpots:DetailedEnvSpot[]=[]
 const pillarSpots:DetailedEnvSpot[]=[]
 const torchSpots:DetailedEnvSpot[]=[]
 const spaceSpots:DetailedEnvSpot[]=[]
 const crowdSpots:DetailedEnvSpot[]=[]
 const dir=new THREE.Vector3(look.x-eye.x,0,look.z-eye.z)
 if(dir.lengthSq()<.01)dir.set(0,0,-1)
 dir.normalize()
 const right=new THREE.Vector3(-dir.z,0,dir.x)
 let span=6,rear=5
 if(!bounds.isEmpty())for(const x of [bounds.min.x,bounds.max.x])for(const z of [bounds.min.z,bounds.max.z]){
  const p=new THREE.Vector3(x-look.x,0,z-look.z)
  span=Math.max(span,Math.abs(p.dot(right)));rear=Math.max(rear,p.dot(dir))
 }
 span=THREE.MathUtils.clamp(span,6,24);rear=THREE.MathUtils.clamp(rear,5,23)
 const base=Number.isFinite(bounds.min.y)?THREE.MathUtils.clamp(bounds.min.y-.55,-4,-.7):-1
 const side=span+3,far=rear+6
 let seed=(id*2654435761)>>>0
 const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 const [a,b,c,d]=design.colors
 const mix=(x:number,y:number,t:number)=>new THREE.Color(x).lerp(new THREE.Color(y),t).getHex()
 const parts:Part[]=[]
 let terrain=false
 const toWorld=(lx:number,ly:number,lz:number,rot=0)=>{
  const wp=new THREE.Vector3().copy(look).addScaledVector(right,lx).addScaledVector(dir,lz)
  return {x:wp.x,y:ly,z:wp.z,rotationY:Math.atan2(-dir.x,-dir.z)+rot}
 }
 const add=(shape:Shape,color:number,x:number,y:number,z:number,w:number,h:number,depth:number,rot=0)=>parts.push({shape,color,x,y,z,w,h,d:depth,rot,terrain})
 const box=(color:number,x:number,y:number,z:number,w:number,h:number,depth:number,rot=0)=>add('box',color,x,y,z,w,h,depth,rot)
 const rock=(color:number,x:number,y:number,z:number,w:number,h:number,depth:number)=>add('rock',color,x,y,z,w,h,depth,rnd()*Math.PI)
 const tree=(x:number,z:number,h:number,pine=false,fruit=false)=>{
  if(detailed){
   const wp=toWorld(x,base,z,rnd()*Math.PI*2)
   treeSpots.push({...wp,height:Math.max(4.6,h*1.38)})
   return
  }
  add('cylinder',0x79533a,x,base+h*.32,z,h*.11,h*.64,h*.11)
  for(let j=0;j<3;j++){
   if(pine)add('cone',mix(0x285e49,a,j*.12),x,base+h*(.51+j*.19),z,h*(.62-j*.12),h*.55,h*(.62-j*.12))
   else add('ball',mix(0x3b914d,a,j*.18),x+(j-1)*h*.14,base+h*(.72+j*.08),z+(j%2)*h*.13,h*.61,h*.55,h*.58)
  }
  if(fruit)for(let j=0;j<4;j++)add('ball',j%2?0xffc348:0xe86b43,x+Math.cos(j*1.57)*h*.27,base+h*.82,z+Math.sin(j*1.57)*h*.26,h*.105,h*.105,h*.105)
 }
 const cloud=(x:number,z:number,h:number,s:number)=>{for(let k=0;k<3;k++)add('ball',mix(0xffffff,design.skyBottom,.12),x+(k-1)*s*.64,h+(k===1?s*.16:0),z,s,s*.48,s*.64)}
 const lamp=(x:number,z:number,h:number)=>{
  if(detailed){
   lampSpots.push({...toWorld(x,base,z,0),height:Math.max(3.6,h*1.15)})
   return
  }
  add('cylinder',mix(a,0x49484a,.6),x,base+h/2,z,.18,h,.18);add('ball',0xffdfa1,x,base+h,z,.48,.48,.48)
 }
 const house=(x:number,z:number,w:number,h:number)=>{
  if(detailed){
   const faceRot=x<0?Math.PI/2:-Math.PI/2
   const spot={...toWorld(x,base,z,faceRot),height:Math.max(5.5,h*1.65)}
   if((buildingASpots.length+buildingBSpots.length)%2===0)buildingASpots.push(spot)
   else buildingBSpots.push(spot)
   return
  }
  box(mix(a,0xf7dfba,.42),x,base+h/2,z,w,h,w*.7)
  box(mix(b,0x704b42,.27),x,base+h+.18,z,w*1.12,.4,w*.83)
  for(let j=0;j<3;j++){
   const px=x+(j-1)*w*.3
   box(0x574c47,px,base+h*.64,z-w*.36,w*.21,h*.32,.16)
   box(mix(0x9bd0df,d,.2),px,base+h*.64,z-w*.37,w*.15,h*.24,.12)
  }
  box(c,x,base+h*.22,z-w*.37,w*.2,h*.44,.18)
 }
 const floor=rooms.has(habitat)?mix(a,b,.43):water.has(habitat)?mix(0x368eb5,a,.18):habitat==='snow'?0xd8e9ef:habitat==='desert'?0xd6aa69:habitat==='canyon'?0xbc9273:habitat==='lava'?0x503942:habitat==='temple'?mix(0xb5aa8e,b,.22):mix(0x7ba85b,a,.22)
 terrain=true
 if(habitat!=='space'&&habitat!=='sky'){
  // Rendered only behind the game, independent of collision and game depth.
  box(floor,0,base-.36,0,150,.6,150)
  for(let i=-10;i<=10;i++)for(let j=-8;j<=11;j++){
   const x=i*4.5,z=j*4.5
   if(water.has(habitat)){if((i+j+id)%3===0)box(mix(floor,0xb9e7eb,.35),x,base-.035,z,2.7,.02,.16+rnd()*.18,rnd()*.3)}
   else if(habitat==='lava'){if((i*3+j+id)%4===0)box(0xd87939,x,base-.035,z,3.8,.02,.17,rnd()*.8)}
   else box(mix(floor,(i+j)%2?0xeeeecc:0x655c62,.055+rnd()*.15),x,base-.035,z,4.42,.022,4.42)
  }
 }
 terrain=false
 if(rooms.has(habitat)){
  const wall=habitat==='cave'?mix(0x373242,a,.35):mix(a,design.skyBottom,.36),h=habitat==='sports'?14:11
  box(wall,0,base+h/2,far+7,2*side+22,h,1)
  for(const s of [-1,1])box(mix(wall,b,.18),s*(side+7),base+h/2,far/2,1,h,far+20)
  for(let i=-4;i<=4;i++){
   const x=i*(side+6)/4
   box(mix(a,0x343b48,.35),x,base+h/2,far+6.3,.65,h,.8)
   box(mix(c,0xffecd1,.28),x,base+h-.7,far+5.8,2.4,.25,.45)
  }
  box(mix(b,0x594a43,.4),0,base+.4,far+6.3,2*side+21,.8,.3)
  for(let i=0;i<7;i++){
   const x=(i-3)*(side+4)*.29,z=far+(i%2)*1.8
   if(habitat==='kitchen'){
    box(mix(0xf8e9ce,b,.22),x,base+1.05,z,3.4,2.1,2.3);box(mix(0x5e7779,a,.2),x,base+2.15,z,3.65,.2,2.5)
    for(let j=0;j<3;j++){add('cylinder',j%2?0xa9b7bc:0xd8a964,x+(j-1),base+2.65,z,.75,.7,.75);box(c,x+(j-1),base+.95,z-1.18,.58,.1,.12)}
   }else if(habitat==='sports'||habitat==='theater'){
    for(let j=0;j<3;j++){
     box(mix(a,b,j*.25),x,base+.45+j*.66,z+j*.9,3.5,.9,1.4)
     if(detailed){
      if((i+j)%2===0)crowdSpots.push({...toWorld(x,base+.9+j*.66,z+j*.9,0),height:1.65})
     }else{
      for(let k=0;k<3;k++)box(mix(c,d,(k+j)%3*.3),x+(k-1),base+1.03+j*.66,z+j*.9,.86,.33,.84)
     }
    }
   }else if(habitat==='manor'||habitat==='gallery'){
    box(mix(b,0x6d5548,.3),x,base+2.4,z,3.4,4.8,1.25)
    for(let j=0;j<3;j++){box(0xe4cfa5,x,base+1+j*1.4,z-.67,3.1,.13,1.1);for(let k=0;k<4;k++)box(mix(a,c,rnd()),x+(k-1.5)*.7,base+1.55+j*1.4,z-.8,.5,.9,.5)}
   }else if(habitat==='cave'){
    if(detailed){
     boulderSpots.push({...toWorld(x,base-.3,z,rnd()*Math.PI*2),height:4.2+rnd()*2.0,tint:0x8b95a8})
    }else{
     for(let j=0;j<3;j++){rock(mix(a,0x373244,.6),x+j*.8,base+2+j*.8,z,3+j,4+j,3);add('cone',mix(c,0xb8a9df,.35),x+j,base+1,z-1.8,.7,1.8,.7)}
    }
   }else if(habitat==='aquarium'){
    box(0x265b78,x,base+2.5,z,3.9,5,2);box(0x83c9db,x,base+2.5,z-1.05,3.4,4.4,.22)
    for(let k=0;k<3;k++)add('ball',mix(c,0xf3ba75,rnd()),x+(k-1),base+1.8+k*.9,z-1.2,.65,.35,.25)
   }else{
    box(mix(a,b,.5),x,base+.9,z,3.4,1.8,2.1);box(mix(c,0xe1ddc8,.34),x,base+1.9,z,3.65,.22,2.3)
    for(let k=0;k<3;k++)box(mix(d,c,rnd()),x+(k-1)*.95,base+2.3+k*.22,z,.76,.6+k*.4,.8)
    box(mix(b,0x404b61,.4),x,base+3.9,z+1,2.8,1.6,.25)
    for(let k=0;k<3;k++)box(mix(c,0x9ee4ea,k*.25),x+(k-1)*.75,base+3.9,z+.83,.52,.8,.13)
   }
  }
  for(const s of [-1,1])for(let i=0;i<5;i++){const x=s*(side+4),z=-rear*.45+i*(rear+12)/4;box(mix(b,a,.4),x,base+1.2,z,2.2,2.4,2.8);box(c,x,base+2.5,z,2.4,.2,3);lamp(x-s*1.1,z,3.8)}
 }else if(habitat==='space'||habitat==='sky'){
  for(let i=0;i<15;i++){
   const x=(i-7)*7+(rnd()-.5)*4,z=far+8+rnd()*17
   if(habitat==='space'){
    if(detailed){
     if(i%3===0)spaceSpots.push({...toWorld(x,base+1+rnd()*6,z,rnd()*Math.PI*2),height:5.5+rnd()*2.5})
     else if(i%2===0)boulderSpots.push({...toWorld(x,base+2+rnd()*10,z,rnd()*Math.PI*2),height:3.2+rnd()*3.5,tint:0x8fa3bf,emissive:0x1e293b,emissiveIntensity:0.3})
    }else{
     rock(mix(a,b,rnd()),x,base+3+rnd()*16,z,3+rnd()*7,2+rnd()*6,3+rnd()*5);add('ball',mix(c,0xf6dfb5,rnd()),x,base-6-rnd()*5,z-7,5,3,5)
    }
   }else {cloud(x,z,base-3+rnd()*4,5+rnd()*4);cloud(x,z+14,base+9+rnd()*7,4+rnd()*3)}
  }
  for(let i=0;i<24;i++){
   const s=i%2?1:-1,x=s*(span+4+rnd()*9),z=-rear+i*(rear+15)/24
   if(habitat==='sky')cloud(x,z,base-4+rnd()*2,5+rnd()*4)
   else if(detailed){
    if(i%3===0)boulderSpots.push({...toWorld(x,base-3+rnd()*3,z,rnd()*Math.PI*2),height:2.8+rnd()*1.6,tint:0x8fa3bf,emissive:0x1e293b,emissiveIntensity:0.3})
   }else rock(mix(a,b,rnd()),x,base-5+rnd()*4,z,4,2.8,4)
  }
  for(let i=0;i<40;i++)add('ball',0xffefd3,(rnd()-.5)*120,base-15+rnd()*45,far+25+rnd()*35,.12,.12,.12)
  // Far companions fill the two rear corners. Added last so every earlier prop keeps its seeded position.
  if(habitat==='space'&&detailed)for(let i=0;i<6;i++){
   const s=i%2?1:-1,x=s*(span+9+(i>>1)*6+rnd()*3),z=far+5+rnd()*10
   if(i<2)spaceSpots.push({...toWorld(x,base+2+rnd()*3,z,rnd()*Math.PI*2),height:4.5+rnd()*1.5})
   else boulderSpots.push({...toWorld(x,base+1+rnd()*8,z,rnd()*Math.PI*2),height:2.4+rnd()*2,tint:0x8fa3bf,emissive:0x1e293b,emissiveIntensity:0.3})
  }
 }else{
  const snowFrost=habitat==='snow'?{tint:0xe8f5ff,emissive:0x7aa6cc,emissiveIntensity:0.48}:{}
  for(let i=0;i<11;i++){
   const x=(i-5)*(side+15)/5+(rnd()-.5)*4,z=far+12+rnd()*12,h=6+rnd()*9
   if(detailed){
    if(i%2===0){
     const wp=toWorld(x,base-2.6,z,(rnd()-.5)*1.4)
     mountainSpots.push({...wp,height:h*1.45,...snowFrost})
    }
   }else{
    const color=habitat==='snow'?mix(0x93b0c9,0xf0f6fa,rnd()):habitat==='desert'?mix(0xc18b4d,0xe9c38a,rnd()):habitat==='lava'?mix(0x402f3c,0x83504c,rnd()):habitat==='canyon'?mix(0x967259,0xcf9d7d,rnd()):mix(0x71947c,a,.35)
    rock(color,x,base+h*.22,z,11+rnd()*8,h,9+rnd()*8)
    if(habitat==='snow')rock(0xeaf5ff,x,base+h*.62,z,5,h*.36,5)
   }
  }
  for(let i=0;i<16;i++){
   const s=i%2?1:-1,x=s*(span+2.5+rnd()*4),z=-rear*.7+Math.floor(i/2)*(rear+14)/7,h=3.2+rnd()*3
   if(habitat==='forest'||habitat==='orchard'||habitat==='snow'||habitat==='river')tree(x,z,h,habitat==='snow'||id%3===0,habitat==='orchard')
   else if(habitat==='desert'){
    add('cylinder',0x658c58,x,base+h*.4,z,.48,h*.8,.48)
    for(const k of [-1,1]){box(0x658c58,x+k*.46,base+h*.5,z,.85,.25,.28);add('cylinder',0x658c58,x+k*.83,base+h*.66,z,.28,h*.42,.28)}
    if(detailed)boulderSpots.push({...toWorld(x,base-.2,z+1,rnd()*Math.PI*2),height:1.6+rnd()*.8})
    else rock(0xbc9266,x,base+.22,z+1,1.2,.6,.9)
   }else if(habitat==='street'||habitat==='market'||habitat==='port'){house(x,z,3.1+rnd()*1.9,h);lamp(x-s*1.8,z-1.5,3.1)}
   else if(habitat==='sea'){
    if(detailed)boulderSpots.push({...toWorld(x,base-.3,z,rnd()*Math.PI*2),height:1.8+rnd()*.9})
    else rock(0xdfc399,x,base+.3,z,3.3,.8,2.8)
    if(i%2===0){
     if(detailed)treeSpots.push({...toWorld(x,base,z,rnd()*Math.PI*2),height:4.4+rnd()*1.6})
     else{add('cylinder',0x95734f,x,base+1.6,z,.28,3.4,.28);for(let j=0;j<5;j++)add('ball',mix(0x58964f,a,.1),x+Math.cos(j*1.26)*.8,base+3.25,z+Math.sin(j*1.26)*.8,1.9,.32,.65,j*1.26)}
    }
   }else if(habitat==='temple'){
    if(detailed){
     pillarSpots.push({...toWorld(x,base,z,0),height:Math.max(4.8,h*1.35)})
     if(i%2===0)torchSpots.push({...toWorld(x-s*1.4,base,z-.6,0),height:2.8})
    }else{
     box(mix(0xc7b898,a,.2),x,base+h/2,z,.85,h,.85);box(b,x,base+h,z,1.3,.4,1.3);box(b,x,base+.3,z,1.4,.6,1.4)
    }
   }else{
    if(detailed){
     boulderSpots.push({...toWorld(x,base-.35,z,rnd()*Math.PI*2),height:Math.max(2.6,h*.95),...snowFrost})
    }else{
     rock(mix(a,b,rnd()),x,base+h*.25,z,3+rnd()*3,h*.7,3);rock(mix(c,b,.55),x-1,base+.3,z+1,1.2,.7,1.1)
    }
   }
  }
  for(let i=0;i<7;i++)cloud((i-3)*11,far+21+rnd()*8,base+14+rnd()*7,3.8+rnd()*2.4)
 }
 const geometries:Record<Shape,THREE.BufferGeometry>={
  box:new THREE.BoxGeometry(1,1,1),ball:new THREE.SphereGeometry(.5,14,10),cone:new THREE.ConeGeometry(.5,1,9),
  cylinder:new THREE.CylinderGeometry(.5,.5,1,10),rock:new THREE.IcosahedronGeometry(.5,1),
 }
 const terrainPattern:SurfacePattern=water.has(habitat)?'water':habitat==='snow'?'snow':habitat==='desert'||habitat==='canyon'?'sand':habitat==='lava'?'lava':habitat==='forest'||habitat==='orchard'?'grass':habitat==='kitchen'||habitat==='manor'||habitat==='toys'||habitat==='theater'?'wood':habitat==='factory'||habitat==='laboratory'||habitat==='transport'?'metal':'stone'
 const propPattern:SurfacePattern=habitat==='factory'||habitat==='laboratory'||habitat==='transport'?'metal':habitat==='kitchen'||habitat==='manor'||habitat==='toys'||habitat==='theater'?'wood':habitat==='snow'?'snow':'stone'
 const dummy=new THREE.Object3D(),color=new THREE.Color()
 for(const shape of Object.keys(geometries) as Shape[]){
  const lists=[parts.filter(item=>item.shape===shape&&!item.terrain),parts.filter(item=>item.shape===shape&&item.terrain)]
  if(lists.every(list=>!list.length)){geometries[shape].dispose();continue}
  for(const [batch,list] of lists.entries()){
  if(!list.length)continue
  const isTerrain=batch===1
  const pattern=isTerrain?terrainPattern:propPattern
  const tex=createSurfaceTexture(pattern,isTerrain?6:1)
  const isWaterTerrain=isTerrain&&water.has(habitat)
  const mat=new THREE.MeshStandardMaterial({
   color:0xffffff,
   map:tex??undefined,
   flatShading:shape==='rock',
   roughness:isWaterTerrain?.24:isTerrain&&habitat==='snow'?.52:pattern==='metal'?.42:isTerrain?.78:.68,
   metalness:isWaterTerrain?.22:pattern==='metal'?.28:.05,
  })
  const m=new THREE.InstancedMesh(geometries[shape].clone(),mat,list.length)
  for(const [i,item] of list.entries()){
   dummy.position.copy(look).addScaledVector(right,item.x).addScaledVector(dir,item.z);dummy.position.y=item.y
   dummy.rotation.set(0,Math.atan2(-dir.x,-dir.z)+item.rot,0);dummy.scale.set(item.w,item.h,item.d);dummy.updateMatrix()
   m.setMatrixAt(i,dummy.matrix);m.setColorAt(i,color.setHex(item.color))
  }
  m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true
  m.userData.environmentTerrain=isTerrain
  m.computeBoundingSphere();root.add(m)
  }
  geometries[shape].dispose()
 }
 const totalDetailed=treeSpots.length+boulderSpots.length+mountainSpots.length+buildingASpots.length+buildingBSpots.length+lampSpots.length+pillarSpots.length+torchSpots.length+spaceSpots.length+crowdSpots.length
 return {root,habitat,instances:parts.length+totalDetailed,span,rear,base,dir,right,treeSpots,boulderSpots,mountainSpots,buildingASpots,buildingBSpots,lampSpots,pillarSpots,torchSpots,spaceSpots,crowdSpots}
}
