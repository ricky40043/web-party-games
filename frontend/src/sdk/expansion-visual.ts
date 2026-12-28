import * as THREE from 'three'

type Theme = 'water' | 'volcano' | 'forest' | 'space' | 'workshop' | 'arena'
export function visualTheme(id: string, title: string): Theme {
  const s = id + ' ' + title
  if (/lava|volcan|火山|熔岩/.test(s)) return 'volcano'
  if (/water|river|ocean|boat|(?:^|-)sea(?:-| )|surf|fish|pool|水|河|海|艇|魚/.test(s)) return 'water'
  if (/space|planet|moon|星球|太空|宇宙/.test(s)) return 'space'
  if (/forest|jungle|vine|garden|wood|草地|森林|叢林|藤蔓|花園/.test(s)) return 'forest'
  if (/factory|robot|gear|tower-smash|cog|工廠|機械|積木|齒輪/.test(s)) return 'workshop'
  return 'arena'
}

const palette: Record<Theme, {skyTop:number;skyBottom:number;fogColor:number;land:number;accent:number;cloud:number}> = {
  water: {skyTop:0x2588d5,skyBottom:0xcaf2f9,fogColor:0xcaf2f9,land:0x73a79a,accent:0x64a8c0,cloud:0xf1fcff},
  volcano: {skyTop:0x723e65,skyBottom:0xffc59b,fogColor:0xf3bba4,land:0x624757,accent:0xb86c50,cloud:0xf2bfa3},
  forest: {skyTop:0x3198df,skyBottom:0xe3f6d2,fogColor:0xd9f1d6,land:0x61965c,accent:0x3b785c,cloud:0xffffff},
  space: {skyTop:0x171d51,skyBottom:0x665c9f,fogColor:0x7774a0,land:0x56567f,accent:0x9a8bc1,cloud:0xbab8ff},
  workshop: {skyTop:0x4f94ce,skyBottom:0xffe9c2,fogColor:0xe5e4cf,land:0x71869c,accent:0xd1a56a,cloud:0xfff5dd},
  arena: {skyTop:0x328dde,skyBottom:0xffefcf,fogColor:0xe0f2fe,land:0x79ad83,accent:0x568baf,cloud:0xffffff},
}
export function visualSky(theme: Theme) {
  const {skyTop,skyBottom,fogColor}=palette[theme]
  return {skyTop,skyBottom,fogColor}
}

/** Only magnify if every corner of the conservative gameplay bounds fits.
 * Return the original framing for long courses, offscreen objects or invalid bounds.
 * Existing game-specific camera positions and gameplay coordinates remain unchanged.
 */
export function safeGameplayZoom(camera: THREE.PerspectiveCamera, bounds: THREE.Box3, point = new THREE.Vector3()): number {
  if(bounds.isEmpty() || !Number.isFinite(camera.zoom) || camera.zoom<=0) return 1
  camera.updateMatrixWorld(true)
  let x=0,y=0
  for(const a of [bounds.min.x,bounds.max.x]) for(const b of [bounds.min.y,bounds.max.y]) for(const c of [bounds.min.z,bounds.max.z]){
    point.set(a,b,c).applyMatrix4(camera.matrixWorldInverse)
    if(point.z>=-camera.near) return 1
    point.applyMatrix4(camera.projectionMatrix)
    if(!Number.isFinite(point.x)||!Number.isFinite(point.y)) return 1
    x=Math.max(x,Math.abs(point.x)/camera.zoom)
    y=Math.max(y,Math.abs(point.y)/camera.zoom)
  }
  return Math.max(1,Math.min(1.24,.94/Math.max(x,.001),.80/Math.max(y,.001)))
}

/** Zoom out immediately when required; zoom in gently. Bounds include inactive meshes
 * intentionally: a newly appearing hazard should not be clipped by an aggressive zoom.
 */
export class GameplayFraming {
  private bounds = new THREE.Box3()
  private point = new THREE.Vector3()
  update(camera: THREE.PerspectiveCamera, field: THREE.Object3D, dt: number) {
    this.bounds.setFromObject(field)
    const target=safeGameplayZoom(camera,this.bounds,this.point)
    const next=Math.min(target,camera.zoom+Math.max(0,Math.min(.05,dt))*.85)
    if(Math.abs(next-camera.zoom)>.0001){camera.zoom=next;camera.updateProjectionMatrix()}
  }
  reset(camera: THREE.PerspectiveCamera) {
    camera.zoom=1;camera.updateProjectionMatrix()
  }
}


/** Fit actual mesh projections, not corners of one huge union AABB. Only explicitly
 * tagged non-interactive decor is ignored; hidden hazard pools remain conservative.
 * Max 1.85x magnification; never force a tighter view on a board that already fills it. */
export function composedGameplayZoom(camera:THREE.PerspectiveCamera,field:THREE.Object3D){
  camera.updateMatrixWorld(true);field.updateWorldMatrix(true,true)
  const p=new THREE.Vector3();let x=0,y=0,count=0,invalid=false
  function visit(node:THREE.Object3D){
    if(node.userData.cameraDecor===true)return
    if(node instanceof THREE.Mesh){
      const geo=node.geometry
      if(!geo.boundingBox)geo.computeBoundingBox()
      const b=geo.boundingBox
      if(b&&!b.isEmpty()){
        for(const px of [b.min.x,b.max.x])for(const py of [b.min.y,b.max.y])for(const pz of [b.min.z,b.max.z]){
          p.set(px,py,pz).applyMatrix4(node.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
          if(p.z>=-camera.near){invalid=true;continue}
          p.applyMatrix4(camera.projectionMatrix)
          if(!Number.isFinite(p.x+p.y)){invalid=true;continue}
          x=Math.max(x,Math.abs(p.x)/camera.zoom);y=Math.max(y,Math.abs(p.y)/camera.zoom);count++
        }
      }
    }
    for(const child of node.children)visit(child)
  }
  visit(field)
  return invalid||!count?1:Math.max(1,Math.min(1.85,.94/Math.max(x,.001),.82/Math.max(y,.001)))
}
export class ComposedGameplayFraming{
  private elapsed=1
  private target=1
  private initialized=false
  update(camera:THREE.PerspectiveCamera,field:THREE.Object3D,dt:number,_players?:readonly THREE.Object3D[],_rest?:THREE.Vector3){
    // Sample at 10Hz to keep moving hazards in view, without per-frame traversal.
    this.elapsed+=Math.max(0,Math.min(.1,dt))
    if(this.elapsed>=.1){
      this.target=composedGameplayZoom(camera,field)
      this.elapsed=0
    }
    const next=this.initialized?Math.min(this.target,camera.zoom+Math.max(0,Math.min(.05,dt))*1.4):this.target
    this.initialized=true
    if(Math.abs(next-camera.zoom)>.0001){camera.zoom=next;camera.updateProjectionMatrix()}
  }
  reset(camera:THREE.PerspectiveCamera){
    camera.zoom=1;camera.updateProjectionMatrix();this.elapsed=1;this.initialized=false;this.target=1
  }
}

/** What the board covers on screen before any magnification, in -1..1 units. */
export interface FieldExtent {x0:number;x1:number;y0:number;y1:number}
/** Room between the round title and the score strip. */
const SAFE={x:.95,bottom:-.72,top:.68}
/** Measure the board as the unzoomed camera sees it. Players count as their standing height and name
 * tag (skinned bounds are unusable), decor and anything parked outside the picture is ignored. */
export function fieldExtent(camera:THREE.PerspectiveCamera,field:THREE.Object3D,players:readonly THREE.Object3D[]=[]):FieldExtent|null{
  camera.updateMatrixWorld(true);field.updateWorldMatrix(true,true)
  const tan=Math.tan(THREE.MathUtils.degToRad(camera.fov)/2),p=new THREE.Vector3(),skip=new Set(players)
  let out:FieldExtent|null=null
  const add=(box:THREE.Box3,matrix:THREE.Matrix4)=>{
    let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity
    for(const px of [box.min.x,box.max.x])for(const py of [box.min.y,box.max.y])for(const pz of [box.min.z,box.max.z]){
      p.set(px,py,pz).applyMatrix4(matrix).applyMatrix4(camera.matrixWorldInverse)
      if(!(p.z<-camera.near))return
      const x=p.x/-p.z/tan/camera.aspect,y=p.y/-p.z/tan
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)
    }
    if(!Number.isFinite(x0+x1+y0+y1)||x1<-1||x0>1||y1<-1||y0>1)return
    out=out?{x0:Math.min(out.x0,x0),x1:Math.max(out.x1,x1),y0:Math.min(out.y0,y0),y1:Math.max(out.y1,y1)}:{x0,x1,y0,y1}
  }
  const visit=(node:THREE.Object3D)=>{
    if(node.userData.cameraDecor===true||skip.has(node)||!node.visible)return
    if(node instanceof THREE.Mesh&&!(node instanceof THREE.SkinnedMesh)){
      if(!node.geometry.boundingBox)node.geometry.computeBoundingBox()
      const b=node.geometry.boundingBox
      if(b&&!b.isEmpty())add(b,node.matrixWorld)
    }
    for(const child of node.children)visit(child)
  }
  visit(field)
  const body=new THREE.Box3(new THREE.Vector3(-.5,0,-.5),new THREE.Vector3(.5,2.8,.5))
  for(const who of players)if(who.visible)add(body,who.matrixWorld)
  return out
}
/** Magnify, then slide the picture up or down so the board fills the room it has. A board that is
 * limited by its width sits in the lower part, with scenery above it instead of bare floor below. */
export function fitExtent(seen:FieldExtent){
  // A ring or a ball on its way out only counts up to the edge of the picture.
  const edge=(v:number)=>Math.max(-1,Math.min(1,v)),e={x0:edge(seen.x0),x1:edge(seen.x1),y0:edge(seen.y0),y1:edge(seen.y1)}
  const h=Math.max(.01,e.y1-e.y0),room=SAFE.top-SAFE.bottom
  const zoom=Math.max(1,Math.min(2,SAFE.x/Math.max(.01,Math.abs(e.x0),Math.abs(e.x1)),room/h))
  const slack=room-h*zoom
  const shift=slack>=0?SAFE.bottom+slack*.15-e.y0*zoom:(SAFE.bottom+SAFE.top)/2-(e.y0+e.y1)/2*zoom
  return {zoom,shift:Math.max(-1,Math.min(1,shift))}
}
/** A board that would not get visibly bigger is left alone; moving it a little only looks different. */
export const WORTH_REFRAMING=1.15
/** Opens quickly for anything that leaves the picture and closes in very slowly, so a jump or a flying
 * ball never makes the camera breathe. */
export class FieldFraming{
  private elapsed=1
  private seen:FieldExtent|null=null
  private zoom=0
  private shift=0
  /** The framing the game always had; kept until refitting has been clearly bigger for a while. */
  private original:ComposedGameplayFraming|null=null
  private worth=0
  private floor=1
  update(camera:THREE.PerspectiveCamera,field:THREE.Object3D,dt:number,players:readonly THREE.Object3D[]=[],rest?:THREE.Vector3){
    if(!this.zoom&&!this.original&&!this.gains(camera,field,players))this.original=new ComposedGameplayFraming()
    if(this.original){
      this.original.update(camera,field,dt)
      const step=Math.max(0,Math.min(.1,dt));this.elapsed+=step
      if(this.elapsed<.1||(rest&&rest.distanceTo(camera.position)>6))return
      this.worth=this.gains(camera,field,players)?this.worth+this.elapsed:0;this.elapsed=0
      if(this.worth<1)return
      this.original=null;this.zoom=camera.zoom;this.elapsed=1
    }
    // A close-up shot is composed by the game itself.
    if(rest&&rest.distanceTo(camera.position)>6){camera.zoom=1;camera.view=null;camera.updateProjectionMatrix();return}
    const step=Math.max(0,Math.min(.1,dt));this.elapsed+=step
    if(this.elapsed>=.1){
      const now=fieldExtent(camera,field,players),k=.004;this.elapsed=0
      // Measure the original framing without our own up/down slide.
      camera.view=null;camera.updateProjectionMatrix()
      const was=composedGameplayZoom(camera,field);this.floor=was<this.floor||!this.seen?was:Math.min(was,this.floor+.06)
      if(now){const s=this.seen;this.seen=s?{
        x0:Math.min(now.x0,s.x0+(now.x0-s.x0)*k),x1:Math.max(now.x1,s.x1+(now.x1-s.x1)*k),
        y0:Math.min(now.y0,s.y0+(now.y0-s.y0)*k),y1:Math.max(now.y1,s.y1+(now.y1-s.y1)*k)}:now}
    }
    // Never end up further away than the original framing would be, and catch up with it as fast as it
    // does: something flying past must not leave the board small for the next twenty seconds.
    const fit=this.seen?fitExtent(this.seen):{zoom:1,shift:0},goal=fit.zoom<this.floor?{zoom:this.floor,shift:0}:fit,ease=this.zoom?1-Math.exp(-5*step):1
    this.zoom+=(goal.zoom-this.zoom)*ease;this.shift+=(goal.shift-this.shift)*ease
    camera.zoom=this.zoom
    camera.view={enabled:true,fullWidth:2,fullHeight:2,offsetX:0,offsetY:this.shift,width:2,height:2}
    camera.updateProjectionMatrix()
  }
  private gains(camera:THREE.PerspectiveCamera,field:THREE.Object3D,players:readonly THREE.Object3D[]){
    const now=fieldExtent(camera,field,players)
    return Boolean(now)&&fitExtent(now!).zoom>=composedGameplayZoom(camera,field)*WORTH_REFRAMING
  }
  reset(camera:THREE.PerspectiveCamera){
    camera.zoom=1;camera.view=null;camera.updateProjectionMatrix();this.elapsed=1;this.seen=null;this.zoom=0;this.shift=0;this.original=null;this.worth=0;this.floor=1
  }
}

/** Decorative geometry is behind the initial gameplay bounds, never part of physics.
 * No new ground is placed underneath hazards. Shared geometry/materials keep the cost low.
 */
export function buildVisualBackdrop(theme:Theme, field:THREE.Object3D, eye:THREE.Vector3, look:THREE.Vector3) {
  const root=new THREE.Group()
  const bounds=new THREE.Box3().setFromObject(field)
  const clouds: {mesh:THREE.Mesh;base:number;phase:number;depth:number}[]=[]
  if(bounds.isEmpty()) return {root,update:(_t:number)=>{}}
  const dir=new THREE.Vector3(look.x-eye.x,0,look.z-eye.z)
  if(dir.lengthSq()<.001)dir.set(0,0,-1)
  dir.normalize()
  const right=new THREE.Vector3(-dir.z,0,dir.x)
  let rear=0,width=0
  for(const x of [bounds.min.x,bounds.max.x]) for(const z of [bounds.min.z,bounds.max.z]){
    const offset=new THREE.Vector3(x-look.x,0,z-look.z)
    rear=Math.max(rear,offset.dot(dir));width=Math.max(width,Math.abs(offset.dot(right)))
  }
  if(!Number.isFinite(rear+width)||rear>100) return {root,update:(_t:number)=>{}}
  const colors=palette[theme]
  const land=new THREE.MeshStandardMaterial({color:colors.land,roughness:1,flatShading:true})
  const accent=new THREE.MeshStandardMaterial({color:colors.accent,roughness:.85,flatShading:true})
  const cloud=new THREE.MeshBasicMaterial({color:colors.cloud})
  const hillGeo=new THREE.ConeGeometry(1,1,5)
  const pillarGeo=new THREE.BoxGeometry(1,1,1)
  const cloudGeo=new THREE.IcosahedronGeometry(1,1)
  const position=(m:THREE.Mesh,side:number,depth:number,y:number)=>{
    m.position.copy(look).addScaledVector(dir,depth).addScaledVector(right,side);m.position.y=y;root.add(m)
  }
  const span=Math.max(28,Math.min(65,width+15)),depth=Math.max(24,rear+12)
  const trunkGeo=new THREE.CylinderGeometry(.65,.9,1,6)
  const planetGeo=new THREE.IcosahedronGeometry(1,1)
  for(let i=0;i<9;i++){
    const side=(i-4)*span/4
    const h=5+(i*7%5)*1.3,d=depth+(i%3)*3
    if(theme==='space'){
      const planet=new THREE.Mesh(planetGeo,i%2?land:accent)
      planet.scale.setScalar(2.5+(i%3)*.9);position(planet,side,d,4+(i%4)*3)
    }else if(theme==='forest'){
      const trunk=new THREE.Mesh(trunkGeo,accent);trunk.scale.set(.7,h*.65,.7);position(trunk,side,d,h*.325-1)
      for(let j=0;j<2;j++){
        const canopy=new THREE.Mesh(hillGeo,land);canopy.scale.set(3.6-j*.7,h*.7,3.6-j*.7)
        position(canopy,side,d,h*.5+j*h*.25)
      }
    }else if(theme==='workshop'){
      const m=new THREE.Mesh(pillarGeo,i%2?land:accent);m.scale.set(3.6,h,3.6);position(m,side,d,h/2-1)
      const cap=new THREE.Mesh(pillarGeo,accent);cap.scale.set(4,.4,4);position(cap,side,d,h-.8)
    }else if(theme==='arena'){
      const stand=new THREE.Mesh(pillarGeo,land);stand.scale.set(5.5,2.6,3.2);position(stand,side,d,.3)
      const rail=new THREE.Mesh(pillarGeo,accent);rail.scale.set(5.8,.22,.35);position(rail,side,d,2)
      const flag=new THREE.Mesh(pillarGeo,i%2?accent:land);flag.scale.set(1.8,1.05,.1);position(flag,side+.7,d,4.6)
      const pole=new THREE.Mesh(trunkGeo,accent);pole.scale.set(.12,3,.12);position(pole,side,d,3.6)
    }else{
      const m=new THREE.Mesh(hillGeo,i%2?land:accent)
      m.scale.set(theme==='water'?8:6.5,theme==='water'?h*.65:h*1.35,6)
      position(m,side,d,(theme==='water'?h*.65:h*1.35)/2-1)
    }
  }
  for(let i=0;i<5;i++){
    const side=(i-2)*span/2
    const m=new THREE.Mesh(cloudGeo,cloud);m.scale.set(4.5,1.3,2)
    position(m,side,depth+10,11+i%3*2)
    clouds.push({mesh:m,base:side,phase:i*1.7,depth:depth+10})
  }
  const used=new Set(root.children.map(obj=>(obj as THREE.Mesh).geometry))
  for(const geo of [hillGeo,pillarGeo,cloudGeo,trunkGeo,planetGeo])if(!used.has(geo))geo.dispose()
  return {root,update(t:number){
    for(const c of clouds){
      const depthNow=c.depth
      c.mesh.position.x=look.x+dir.x*depthNow+right.x*(c.base+Math.sin(t*.22+c.phase)*1.5)
      c.mesh.position.z=look.z+dir.z*depthNow+right.z*(c.base+Math.sin(t*.22+c.phase)*1.5)
    }
  }}
}

export function enableVisualShadows(field:THREE.Object3D) {
  let budget=48
  field.traverse(obj=>{
    if(!(obj instanceof THREE.Mesh)||Array.isArray(obj.material)||obj.material.transparent) return
    if(!(obj.material instanceof THREE.MeshStandardMaterial))return
    obj.receiveShadow=true
    if(obj.castShadow||budget<=0)return
    const geo=obj.geometry
    if(!geo.boundingBox)geo.computeBoundingBox()
    const b=geo.boundingBox
    if(b && b.max.y-b.min.y>.3 && b.max.y-b.min.y<8){obj.castShadow=true;budget--}
  })
}
