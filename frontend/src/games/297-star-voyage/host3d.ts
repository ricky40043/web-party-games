import * as THREE from 'three'
import {StaticPropLibrary,fitStaticProp} from '@/sdk/three/static-props'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {geometry,palette,labels,type SpaceFrame} from './visual'
import {wrap,stats} from './logic'

export const VOYAGE_MODEL_IDS=['rhythm.meteor','rhythm.ship','rhythm.crystal'] as const
const rad=Math.PI/180
const limit=(n:number)=>Math.max(0,Math.min(1,n))
/** One WebGL context, one scene, shared GLTF templates, scissored player cameras.
 * Physical objects are loaded from the existing registry, never generated.
 * Uses a pinned Quaternius spacecraft, Poly Haven rocks and Kenney fallback assets. No generated physical geometry.
 */
export class VoyageHost3D {
 readonly canvas=document.createElement('canvas')
 private renderer:THREE.WebGLRenderer|null=null
 private scene=new THREE.Scene()
 private camera=new THREE.PerspectiveCamera(58,1,.12,200)
 private assets=new StaticPropLibrary()
 private rocks:THREE.Group[]=[]
 private bennuTemplate:THREE.Group|null=null
 private boulderTemplate:THREE.Group|null=null
 private shipTemplate:THREE.Group|null=null
 private hullZ=0
 private hullY=0
 private nearScenery:THREE.Group[]=[]
 private crystals:THREE.Group[]=[]
 private sceneryRocks:THREE.Group[]=[]
 private streaks:THREE.LineSegments<THREE.BufferGeometry,THREE.LineBasicMaterial>
 private readonly streakPositions=new Float32Array(48*6)
 private readonly streakColors=new Float32Array(48*6)
 private ship:THREE.Group|null=null
 private sky:THREE.Texture|null=null
 private oldSky:THREE.Texture|null=null
 private ready=false
 private closed=false
 private width=1
 private height=1
 constructor(private stage:HTMLElement,private phone=false){
  this.canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;display:block'
  this.canvas.dataset.testid=phone?'voyage-phone-3d':'voyage-host-3d'
  this.canvas.style.pointerEvents='none'
  this.canvas.dataset.assetStatus='loading'
  this.canvas.dataset.cameraMode='first-person-nose'
  this.canvas.dataset.voyageArt='flight-v7-insurgent'
  this.canvas.dataset.photoCredit='ESO/S. Brunier'
  stage.append(this.canvas)
  this.scene.background=new THREE.Color(0x070e22)
  this.camera.position.set(0,0,0);this.camera.lookAt(0,0,-1)
  this.scene.add(new THREE.HemisphereLight(0xe4efff,0x4f515a,1.35))
  const key=new THREE.DirectionalLight(0xffebd9,3.0);key.position.set(-4,5,2);this.scene.add(key)
  const rim=new THREE.DirectionalLight(0x8cb9ed,1.7);rim.position.set(4,2,-5);this.scene.add(rim)
  const fill=new THREE.DirectionalLight(0xc7e3ff,.9);fill.position.set(0,2,3);this.scene.add(fill)
  this.scene.add(this.assets.root)
  const streakGeometry=new THREE.BufferGeometry();streakGeometry.setAttribute('position',new THREE.BufferAttribute(this.streakPositions,3).setUsage(THREE.DynamicDrawUsage));streakGeometry.setAttribute('color',new THREE.BufferAttribute(this.streakColors,3).setUsage(THREE.DynamicDrawUsage))
  this.streaks=new THREE.LineSegments(streakGeometry,new THREE.LineBasicMaterial({color:0xffffff,vertexColors:true,transparent:true,opacity:.83,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false}));this.streaks.frustumCulled=false;this.scene.add(this.streaks)
  try{
   this.renderer=new THREE.WebGLRenderer({canvas:this.canvas,antialias:true,powerPreference:'high-performance'})
   this.renderer.setPixelRatio(1);this.renderer.outputColorSpace=THREE.SRGBColorSpace
   this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.08
   this.canvas.dataset.renderEngine='webgl'
  }catch{this.canvas.dataset.renderEngine='unavailable'}
 }
 private disposeBennu(root:THREE.Object3D){
  const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>()
  root.traverse(o=>{if(o instanceof THREE.Mesh){geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m)}})
  const textures=new Set<THREE.Texture>();materials.forEach(m=>{for(const v of Object.values(m))if(v instanceof THREE.Texture)textures.add(v);m.dispose()});textures.forEach(t=>t.dispose());geometries.forEach(g=>g.dispose())
 }
 private async loadBennu(count:number){
  try{
   const gltf=await new GLTFLoader().loadAsync('/game-assets/voyage-297/bennu.glb')
   if(this.closed){this.disposeBennu(gltf.scene);throw new Error('voyage disposed')}
   this.bennuTemplate=gltf.scene
   gltf.scene.traverse(o=>{if(o instanceof THREE.Mesh){
    if(!o.geometry.getAttribute('normal'))o.geometry.computeVertexNormals()
    for(const m of Array.isArray(o.material)?o.material:[o.material])if(m instanceof THREE.MeshStandardMaterial){m.color.set(0x77716d);m.metalness=0;m.roughness=.94;m.needsUpdate=true}
   }})
   const batch=new THREE.Group()
   for(let i=0;i<count;i++)batch.add(fitStaticProp(gltf.scene.clone(true),1))
   this.canvas.dataset.asteroidModel='nasa-bennu'
   return batch
  }catch(error){
   if(this.closed)throw error
   this.canvas.dataset.asteroidModel='kenney-fallback'
   return this.assets.place(VOYAGE_MODEL_IDS[0],Array.from({length:count},()=>({x:0,y:0,z:0,height:1})))
  }
 }
 private async loadTexturedRocks(count:number){
  try{
   const gltf=await new GLTFLoader().loadAsync('/game-assets/nature/boulder_01/boulder_01_1k.gltf')
   if(this.closed){this.disposeBennu(gltf.scene);throw new Error('voyage disposed')}
   this.boulderTemplate=gltf.scene
   let textured=0
   gltf.scene.traverse(o=>{if(o instanceof THREE.Mesh)for(const m of Array.isArray(o.material)?o.material:[o.material])if(m instanceof THREE.MeshStandardMaterial&&m.map&&m.normalMap){
    m.color.set(0xf1e9df);m.metalness=0;m.roughness=.88;m.side=THREE.FrontSide;m.normalScale.set(.85,.85);m.needsUpdate=true;textured++
   }})
   if(!textured)throw new Error('rock textures missing')
   const batch=new THREE.Group()
   for(let i=0;i<count;i++)batch.add(fitStaticProp(gltf.scene.clone(true),1))
   this.canvas.dataset.asteroidModel='polyhaven-boulder'
   this.canvas.dataset.rockMaterial='original-pbr'
   return batch
  }catch(error){
   if(this.boulderTemplate){this.disposeBennu(this.boulderTemplate);this.boulderTemplate=null}
   if(this.closed)throw error
   return this.loadBennu(count)
  }
 }
 private async loadInsurgent(){
  const gltf=await new GLTFLoader().loadAsync('/game-assets/voyage-297/insurgent.glb')
  if(this.closed){this.disposeBennu(gltf.scene);throw new Error('voyage disposed')}
  this.shipTemplate=gltf.scene
  const rawBounds=new THREE.Box3().setFromObject(gltf.scene)
  const length=rawBounds.getSize(new THREE.Vector3()).z
  if(!Number.isFinite(length)||length<=0)throw new Error('invalid Insurgent geometry')
  // Source geometry points toward +Z; orient its narrower nose toward camera forward (-Z).
  gltf.scene.rotation.y=Math.PI
  gltf.scene.scale.setScalar(5.4/length)
  gltf.scene.updateMatrixWorld(true)
  const bounds=new THREE.Box3().setFromObject(gltf.scene)
  this.hullZ=-bounds.min.z-1.15
  const slope=.48*Math.tan(this.camera.fov*rad/2)
  const point=new THREE.Vector3()
  let upper=-Infinity,textured=0
  gltf.scene.traverse(o=>{if(o instanceof THREE.Mesh){
   const p=o.geometry.getAttribute('position')
   for(let i=0;i<p.count;i++){
    point.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld)
    // Place the real nose below the main playfield; the rear hull remains behind the camera.
    const depth=-point.z-this.hullZ
    if(depth>.15)upper=Math.max(upper,point.y+slope*depth)
   }
   for(const m of Array.isArray(o.material)?o.material:[o.material])if(m instanceof THREE.MeshStandardMaterial&&m.map){
    m.color.set(0xffffff);m.metalness=.08;m.roughness=.65;m.side=THREE.FrontSide
    m.emissive.set(0x101b25);m.emissiveIntensity=.24;m.needsUpdate=true;textured++
   }
  }})
  if(!textured||!Number.isFinite(upper))throw new Error('Insurgent texture or bounds missing')
  this.hullY=-upper-.015
  this.canvas.dataset.hullModel='quaternius-insurgent'
  this.canvas.dataset.hullMaterial='original-texture'
  return gltf.scene
 }
 async load(){
  if(!this.renderer){this.canvas.dataset.assetStatus='webgl-unavailable';return}
  const positions=Array.from({length:12},()=>({x:0,y:0,z:0,height:1}))
  const scenery=Array.from({length:this.phone?5:9},()=>({x:0,y:0,z:0,height:1}))
  const results=await Promise.allSettled([
   this.loadTexturedRocks(positions.length),
   this.loadInsurgent(),
   this.assets.place(VOYAGE_MODEL_IDS[2],positions),
   new THREE.TextureLoader().loadAsync('/game-assets/voyage-297/milkyway.jpg').then(tex=>{
    if(this.closed){tex.dispose();return}
    tex.colorSpace=THREE.SRGBColorSpace;tex.mapping=THREE.EquirectangularReflectionMapping
    this.sky=tex;this.scene.background=tex;this.scene.backgroundIntensity=1.05
    // The photograph is a distant panorama, not a per-context HDR reflection probe.
    // Direct lighting avoids an expensive PMREM bake on mobile and software WebGL.
    this.canvas.dataset.background='eso-milkyway'
   }).catch(async error=>{
    if(this.closed)return
    const tex=await new THREE.TextureLoader().loadAsync('/game-assets/rhythm-kenney/sky.png')
    if(this.closed){tex.dispose();return}
    tex.colorSpace=THREE.SRGBColorSpace;tex.mapping=THREE.EquirectangularReflectionMapping;this.oldSky=tex;this.scene.background=tex;this.canvas.dataset.background='legacy-sky-fallback';throw error
   }),
   this.assets.place(VOYAGE_MODEL_IDS[0],scenery)
  ])
  if(this.closed)return
  const pool=(batch:THREE.Group,output:THREE.Group[])=>{
   for(const obj of [...batch.children]){
    const pivot=new THREE.Group();obj.position.y=-.5;pivot.add(obj);pivot.visible=false;this.scene.add(pivot);output.push(pivot)
   }
  }
  if(results[0].status==='fulfilled')pool(results[0].value,this.rocks)
  if(results[1].status==='fulfilled'){
   this.ship=new THREE.Group()
   this.ship.add(results[1].value);this.scene.add(this.ship)
  }
  if(results[2].status==='fulfilled')pool(results[2].value,this.crystals)
  if(results[4].status==='fulfilled'){
   pool(results[4].value,this.sceneryRocks)
   for(const r of this.sceneryRocks)r.traverse(o=>{if(o instanceof THREE.Mesh)for(const m of Array.isArray(o.material)?o.material:[o.material])if(m instanceof THREE.MeshStandardMaterial){m.color.set(0x746c65);m.roughness=.98;m.metalness=0;m.needsUpdate=true}})
  }
  // Reuse two high-detail PBR meshes for close fly-bys, retaining the cheap
  // distant pool and sharing all geometry/materials across viewports.
  if(this.boulderTemplate){
   for(let i=0;i<2;i++){
    const pivot=new THREE.Group(),obj=fitStaticProp(this.boulderTemplate.clone(true),1)
    obj.position.y=-.5;pivot.add(obj);pivot.visible=false;this.scene.add(pivot);this.nearScenery.push(pivot)
   }
  }
  this.canvas.dataset.nearScenery=String(this.nearScenery.length)
  this.ready=this.nearScenery.length===2&&results.every(r=>r.status==='fulfilled')&&this.canvas.dataset.asteroidModel==='polyhaven-boulder'&&this.canvas.dataset.hullModel==='quaternius-insurgent'
  this.canvas.dataset.sceneryRocks=String(this.sceneryRocks.length)
  this.canvas.dataset.assetIds=[results[0].status==='fulfilled'?'rhythm.meteor':'',results[1].status==='fulfilled'?'quaternius.insurgent':'',results[2].status==='fulfilled'?'rhythm.crystal':''].filter(Boolean).join(',')+(this.sky?',eso.milkyway':this.oldSky?',rhythm.sky':'')+(this.canvas.dataset.asteroidModel==='nasa-bennu'?',nasa.bennu':this.canvas.dataset.asteroidModel==='polyhaven-boulder'?',nature.rock.boulder.01':'')
  this.canvas.dataset.assetStatus=this.ready?'loaded':'failed'
 }
 begin(w:number,h:number){
  const renderer=this.renderer;if(!renderer)return
  const width=Math.max(1,Math.min(this.phone?480:1280,this.stage.clientWidth||960))
  const height=Math.max(1,Math.round(width*h/w))
  if(width!==this.width||height!==this.height){this.width=width;this.height=height;renderer.setSize(width,height,false)}
  renderer.setScissorTest(false);renderer.setViewport(0,0,width,height);renderer.setClearColor(0x030713,1);renderer.clear()
  renderer.setScissorTest(true)
 }
 render(x:number,y:number,w:number,h:number,fullW:number,fullH:number,f:SpaceFrame){
  const renderer=this.renderer;if(!renderer)return
  const sx=this.width/fullW,sy=this.height/fullH
  const vx=Math.round(x*sx),vy=Math.round((fullH-y-h)*sy),vw=Math.max(1,Math.round(w*sx)),vh=Math.max(1,Math.round(h*sy))
  renderer.setViewport(vx,vy,vw,vh);renderer.setScissor(vx,vy,vw,vh)
  this.camera.aspect=w/h;this.camera.updateProjectionMatrix()
  const {cx,cy,r}=geometry(w,h),tan=Math.tan(this.camera.fov*rad/2)
  const active=f.notes.filter(n=>!f.judged.has(n.id)&&n.kind!=='rotate'&&n.t-f.song<=1500&&f.song-n.t<=160)
  const project=(x:number,y:number,z:number)=>new THREE.Vector3((x/w*2-1)*z*tan*this.camera.aspect,(1-y/h*2)*z*tan,-z)
  const placePool=(pool:THREE.Group[],notes:typeof active)=>{
   pool.forEach((object,i)=>{
    const n=notes[i];object.visible=!!n;if(!n)return
    const p=limit(1-(n.t-f.song)/1500),angle=wrap(n.angle-f.roll)*rad,z=5+(1-p)*65
    const px=cx+r*p*p*Math.cos(angle),py=cy+r*p*p*Math.sin(angle)
    object.position.copy(project(px,py,z))
    const size=r*(n.kind==='avoid'?.46:n.kind==='tap'?.23:.17)*(.42+.58*p)
    object.scale.setScalar(size/h*2*z*tan)
    object.rotation.set(f.song*.001+n.id,n.id*.7+f.song*.0008,n.id*.43)
   })
  }
  placePool(this.rocks,active.filter(n=>n.kind==='tap'||n.kind==='avoid'))
  placePool(this.crystals,active.filter(n=>n.kind!=='tap'&&n.kind!=='avoid'))
  // Distant fly-by objects retain the lightweight Kenney LOD. Only active targets
  // use the photographed rock's full PBR mesh; decorative objects never affect scoring.
  this.sceneryRocks.forEach((rock,i)=>{
   const phase=((i*.173+f.song*.00010)%1+1)%1,z=8+(1-phase)*100
   const angle=(i*2.399963-f.roll*rad)
   const distance=r*(1.38+phase*.95)
   rock.position.copy(project(cx+distance*Math.cos(angle),cy+distance*Math.sin(angle),z))
   rock.scale.setScalar((.30+phase*.70)*r/h*2*z*tan*.35)
   rock.rotation.set(i+f.song*.00014,i*.7+f.song*.0002,i*.4);rock.visible=true
  })
  this.nearScenery.forEach((rock,i)=>{
   const phase=((i*.5+f.song*.00019)%1+1)%1
   const z=5+(1-phase)*55,angle=(i===0?-2.65:-.49)-f.roll*rad
   const distance=r*(1.45+phase*.85)
   rock.position.copy(project(cx+distance*Math.cos(angle),cy+distance*Math.sin(angle),z))
   rock.scale.setScalar(r/h*2*z*tan*(.22+.40*phase))
   rock.rotation.set(i+f.song*.0002,i*.8+f.song*.0003,i*.7)
   rock.visible=true
  })
  // Speed streaks are additive VFX, not fake physical props. All share one draw call.
  for(let i=0;i<48;i++){
   const phase=((i*.61803398875+f.song*.00028)%1+1)%1,angle=i*2.399963-f.roll*rad
   const d=r*(.82+phase*1.85),tail=Math.max(r*.76,d-r*(.06+.52*phase*phase))
   const z=16+(1-phase)*60
   const p=project(cx+d*Math.cos(angle),cy+d*Math.sin(angle),z)
   const q=project(cx+tail*Math.cos(angle),cy+tail*Math.sin(angle),z+2)
   this.streakPositions.set([q.x,q.y,q.z,p.x,p.y,p.z],i*6)
   const strength=.24+.76*phase
   this.streakColors.set([.02,.05,.10,.47*strength,.79*strength,strength],i*6)
  }
  this.streaks.geometry.attributes.position.needsUpdate=true
  this.streaks.geometry.attributes.color.needsUpdate=true
  if(this.ship){
   // Keep the full hull ahead of the near plane. Align the deck with the bottom
   // of each viewport, including narrow phone and eight-player tiles.
   this.ship.scale.setScalar(1)
   // Raise the nose only into the space below the actual judgement ring.
   const clearance=Math.min(.48,Math.max(-.15,2*(cy+r)/h-1+.035))
   const lift=(.48-clearance)*tan*.95
   this.ship.position.set(0,this.hullY+lift,this.hullZ)
   this.ship.rotation.set(0,0,Math.sin(f.roll*rad)*.012)
  }
  // The cockpit is fixed relative to the viewer; the universe and incoming notes bank around it.
  this.scene.backgroundRotation.set(.11,1.22+f.song*.000007,-f.roll*rad*.78)
  renderer.render(this.scene,this.camera)
 }
 end(){this.renderer?.setScissorTest(false)}
 dispose(){
  if(this.closed)return;this.closed=true
  for(const r of [...this.rocks,...this.crystals,...this.sceneryRocks,...this.nearScenery])r.removeFromParent()
  this.ship?.removeFromParent();this.sky?.dispose();this.oldSky?.dispose();this.streaks.geometry.dispose();this.streaks.material.dispose()
  if(this.bennuTemplate){this.disposeBennu(this.bennuTemplate);this.bennuTemplate=null}
  if(this.boulderTemplate){this.disposeBennu(this.boulderTemplate);this.boulderTemplate=null}
  if(this.shipTemplate){this.disposeBennu(this.shipTemplate);this.shipTemplate=null}
  this.assets.dispose();this.scene.clear()
  this.renderer?.dispose();this.renderer?.forceContextLoss();this.canvas.remove()
 }
}

/** Screen-space rhythm indicators and text are HUD, not physical scenery. */
export function drawVoyageHostHud(g:CanvasRenderingContext2D,w:number,h:number,f:SpaceFrame){
 const {cx,cy,r}=geometry(w,h),s=stats(f.notes,f.judged)
 const text=(v:string,x:number,y:number,size:number,color='#fff',align:CanvasTextAlign='center')=>{g.font='800 '+Math.max(10,size)+'px system-ui,sans-serif';g.textAlign=align;g.textBaseline='middle';g.fillStyle=color;g.fillText(v,x,y)}
 const circle=(x:number,y:number,size:number,color:string,lw:number)=>{g.beginPath();g.arc(x,y,size,0,Math.PI*2);g.strokeStyle=color;g.lineWidth=lw;g.stroke()}
 circle(cx,cy,r,'#a7ddff88',1.5)
 circle(cx,cy,r*.985,'#5fe5ff22',Math.max(1,r*.028))
 for(let i=0;i<24;i++){const a=i*Math.PI/12;g.beginPath();g.moveTo(cx+Math.cos(a)*r*.94,cy+Math.sin(a)*r*.94);g.lineTo(cx+Math.cos(a)*r*.965,cy+Math.sin(a)*r*.965);g.strokeStyle='#b6edff66';g.lineWidth=1;g.stroke()}
 for(const a of [0,180]){g.beginPath();g.arc(cx,cy,r,(a-32)*rad,(a+32)*rad);g.strokeStyle='#54f3b7';g.lineWidth=r*.045;g.stroke()}
 for(const n of f.notes){
  if(f.judged.has(n.id)||n.t-f.song>1500||f.song-n.t>160)continue
  const p=limit(1-(n.t-f.song)/1500),a=wrap(n.angle-f.roll)*rad,c=palette[n.kind]
  const x=cx+r*Math.cos(a),y=cy+r*Math.sin(a),px=cx+r*p*p*Math.cos(a),py=cy+r*p*p*Math.sin(a)
  if(n.kind==='rotate'){text(n.dir===1?'↻ 順時針':'↺ 逆時針',cx,cy-r*.22,r*.12,c);continue}
  circle(x,y,r*(n.kind==='avoid'?.13:.065),c,Math.max(1,r*.009))
  if(n.kind!=='tap'&&n.kind!=='avoid'){
   circle(px,py,r*.048,c,2);text(labels[n.kind],px,py-r*.10,r*.075,c)
  }
  if(n.kind==='avoid'){circle(px,py,r*(.09+.05*p),'#ff704e',Math.max(1,r*.016));text('閃避',px,py-r*.18,r*.10,c)}
 }
 // Screen-space origin of the ship's hit effect.
 const bx=w*.5,by=h*.86

 if(f.effect&&f.song-f.effect.at<460&&f.song>=f.effect.at){
  const e=f.effect,c=e.grade==='miss'?'#ff907f':'#fff1ab',a=wrap(e.note.angle-f.roll)*rad
  const age=(f.song-e.at)/460,fade=1-age,tx=cx+r*Math.cos(a),ty=cy+r*Math.sin(a)
  g.save()
  if(e.grade!=='miss'&&e.note.kind==='tap'){
   g.globalAlpha=fade*.36;g.strokeStyle='#38aaff';g.lineWidth=Math.max(3,r*.075)
   for(const side of [-1,1]){g.beginPath();g.moveTo(bx+side*r*.18,by);g.lineTo(tx,ty);g.stroke()}
   g.globalAlpha=fade;g.strokeStyle='#56d8ff';g.lineWidth=Math.max(2,r*.035)
   for(const side of [-1,1]){g.beginPath();g.moveTo(bx+side*r*.18,by);g.lineTo(tx,ty);g.stroke()}
   g.strokeStyle='#f1fcff';g.lineWidth=Math.max(1,r*.012);g.beginPath();g.moveTo(bx,by);g.lineTo(tx,ty);g.stroke()
   circle(tx,ty,r*(.045+.24*age),c,Math.max(1,r*.018)*fade)
   for(let i=0;i<8;i++){const k=i*Math.PI/4;g.beginPath();g.moveTo(tx+Math.cos(k)*r*(.06+.18*age),ty+Math.sin(k)*r*(.06+.18*age));g.lineTo(tx+Math.cos(k)*r*(.10+.32*age),ty+Math.sin(k)*r*(.10+.32*age));g.stroke()}
  }else if(e.grade==='miss'&&e.note.kind==='avoid'){
   g.globalAlpha=.45*fade;g.strokeStyle='#ff655a';g.lineWidth=Math.max(2,r*.065);g.strokeRect(0,0,w,h)
  }
  g.restore()
  text(e.grade.toUpperCase(),cx,cy+r*.2,r*.13,c)
 }
 g.fillStyle='rgba(3,12,24,.72)';g.fillRect(0,0,w,h*.105);g.fillRect(0,h*.905,w,h*.095)
 text(f.name??'',w*.04,h*.055,r*.1,'#e6f7ff','left')
 text(s.score.toLocaleString(),w*.96,h*.06,r*.13,'#fff2ba','right')
 text('COMBO '+s.combo,cx,h*.94,r*.10,'#a9edff')
 text('護盾 '+s.shield+'%',w*.04,h*.94,r*.09,'#98efc6','left')
 text('閃避 '+s.evaded,w*.96,h*.94,r*.09,'#ffd4a5','right')
}
