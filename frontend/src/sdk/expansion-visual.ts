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
  update(camera:THREE.PerspectiveCamera,field:THREE.Object3D,dt:number){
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
