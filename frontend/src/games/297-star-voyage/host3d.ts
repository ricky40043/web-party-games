import * as THREE from 'three'
import {StaticPropLibrary} from '@/sdk/three/static-props'
import {geometry,palette,labels,type SpaceFrame} from './visual'
import {wrap,stats} from './logic'

export const VOYAGE_MODEL_IDS=['rhythm.meteor','rhythm.ship','rhythm.crystal'] as const
const rad=Math.PI/180
const limit=(n:number)=>Math.max(0,Math.min(1,n))
/** One WebGL context, one scene, shared GLTF templates, scissored player cameras.
 * Physical objects are loaded from the existing registry, never generated.
 * Uses pinned, locally vendored Kenney assets; no generated physical geometry.
 */
export class VoyageHost3D {
 readonly canvas=document.createElement('canvas')
 private renderer:THREE.WebGLRenderer|null=null
 private scene=new THREE.Scene()
 private camera=new THREE.PerspectiveCamera(58,1,.12,200)
 private assets=new StaticPropLibrary()
 private rocks:THREE.Group[]=[]
 private crystals:THREE.Group[]=[]
 private sceneryRocks:THREE.Group[]=[]
 private streaks:THREE.LineSegments<THREE.BufferGeometry,THREE.LineBasicMaterial>
 private readonly streakPositions=new Float32Array(48*6)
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
  this.canvas.dataset.photoCredit='ESO/S. Brunier'
  stage.append(this.canvas)
  this.scene.background=new THREE.Color(0x070e22)
  this.camera.position.set(0,0,0);this.camera.lookAt(0,0,-1)
  this.scene.add(new THREE.HemisphereLight(0xc1e2ff,0x182039,1.5))
  const key=new THREE.DirectionalLight(0xffe6c9,3);key.position.set(-3,5,2);this.scene.add(key)
  const rim=new THREE.DirectionalLight(0x72c7ff,2);rim.position.set(4,-1,-5);this.scene.add(rim)
  this.scene.add(this.assets.root)
  const streakGeometry=new THREE.BufferGeometry();streakGeometry.setAttribute('position',new THREE.BufferAttribute(this.streakPositions,3).setUsage(THREE.DynamicDrawUsage))
  this.streaks=new THREE.LineSegments(streakGeometry,new THREE.LineBasicMaterial({color:0x84c9ff,transparent:true,opacity:.35,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false}));this.streaks.frustumCulled=false;this.scene.add(this.streaks)
  try{
   this.renderer=new THREE.WebGLRenderer({canvas:this.canvas,antialias:true,powerPreference:'high-performance'})
   this.renderer.setPixelRatio(1);this.renderer.outputColorSpace=THREE.SRGBColorSpace
   this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.2
   this.canvas.dataset.renderEngine='webgl'
  }catch{this.canvas.dataset.renderEngine='unavailable'}
 }
 async load(){
  if(!this.renderer){this.canvas.dataset.assetStatus='webgl-unavailable';return}
  const positions=Array.from({length:12},()=>({x:0,y:0,z:0,height:1}))
  const scenery=Array.from({length:this.phone?5:9},()=>({x:0,y:0,z:0,height:1}))
  const results=await Promise.allSettled([
   this.assets.place(VOYAGE_MODEL_IDS[0],positions),
   this.assets.place(VOYAGE_MODEL_IDS[1],[{x:0,y:0,z:0,height:1}]),
   this.assets.place(VOYAGE_MODEL_IDS[2],positions),
   new THREE.TextureLoader().loadAsync('/game-assets/voyage-297/milkyway.jpg').then(tex=>{
    if(this.closed){tex.dispose();return}
    tex.colorSpace=THREE.SRGBColorSpace;tex.mapping=THREE.EquirectangularReflectionMapping
    this.sky=tex;this.scene.background=tex;this.scene.environment=tex;this.scene.backgroundIntensity=1.15;this.scene.environmentIntensity=.7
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
   const obj=results[1].value.children[0];obj.position.y=0
   // Actual racer GLB points toward -Z. Camera sits above/behind the forward nose;
   // the rear of the model extends behind the near plane, never a chase-camera miniature.
   obj.traverse(o=>{if(o instanceof THREE.Mesh)for(const m of Array.isArray(o.material)?o.material:[o.material])if(m instanceof THREE.MeshStandardMaterial){m.metalness=.64;m.roughness=.36;m.envMapIntensity=.85;m.needsUpdate=true}})
   this.ship.add(obj);this.scene.add(this.ship)
  }
  if(results[2].status==='fulfilled')pool(results[2].value,this.crystals)
  if(results[4].status==='fulfilled')pool(results[4].value,this.sceneryRocks)
  this.ready=results.every(r=>r.status==='fulfilled')
  this.canvas.dataset.sceneryRocks=String(this.sceneryRocks.length)
  this.canvas.dataset.assetIds=VOYAGE_MODEL_IDS.filter((_,i)=>results[i].status==='fulfilled').join(',')+(this.sky?',eso.milkyway':this.oldSky?',rhythm.sky':'')
  this.canvas.dataset.assetStatus=this.ready?'loaded':'failed'
 }
 begin(w:number,h:number){
  const renderer=this.renderer;if(!renderer)return
  const width=Math.max(1,Math.min(this.phone?640:1600,this.stage.clientWidth||960))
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
    const size=r*(n.kind==='avoid'?.48:n.kind==='tap'?.23:.14)*(.28+.72*p)
    object.scale.setScalar(size/h*2*z*tan)
    object.rotation.set(f.song*.001+n.id,n.id*.7+f.song*.0008,n.id*.43)
   })
  }
  placePool(this.rocks,active.filter(n=>n.kind==='tap'||n.kind==='avoid'))
  placePool(this.crystals,active.filter(n=>n.kind!=='tap'&&n.kind!=='avoid'))
  // Decorative fly-by objects stay outside the judgement ring. They share the same
  // licensed meteor GLB as the targets but are never chart notes or collision objects.
  this.sceneryRocks.forEach((rock,i)=>{
   const phase=((i*.173+f.song*.00010)%1+1)%1,z=8+(1-phase)*100
   const angle=(i*2.399963-f.roll*rad)
   const distance=r*(1.16+phase*.82)
   rock.position.copy(project(cx+distance*Math.cos(angle),cy+distance*Math.sin(angle),z))
   rock.scale.setScalar((.34+phase*.65)*r/h*2*z*tan*.34)
   rock.rotation.set(i+f.song*.00014,i*.7+f.song*.0002,i*.4);rock.visible=true
  })
  // Speed streaks are additive VFX, not fake physical props. All share one draw call.
  for(let i=0;i<48;i++){
   const phase=((i*.61803398875+f.song*.00020)%1+1)%1,angle=i*2.399963-f.roll*rad
   const d=r*(.72+phase*1.45),tail=Math.max(r*.68,d-r*(.035+.18*phase))
   const z=16+(1-phase)*60
   const p=project(cx+d*Math.cos(angle),cy+d*Math.sin(angle),z)
   const q=project(cx+tail*Math.cos(angle),cy+tail*Math.sin(angle),z+2)
   this.streakPositions.set([q.x,q.y,q.z,p.x,p.y,p.z],i*6)
  }
  this.streaks.geometry.attributes.position.needsUpdate=true
  if(this.ship){
   this.ship.scale.setScalar(1.35)
   this.ship.position.set(0,-1.62,-.45)
   this.ship.rotation.set(0,0,Math.sin(f.roll*rad)*.045)
  }
  // The cockpit is fixed relative to the viewer; the universe and incoming notes bank around it.
  this.scene.backgroundRotation.set(.11,1.22+f.song*.000012,-f.roll*rad)
  renderer.render(this.scene,this.camera)
 }
 end(){this.renderer?.setScissorTest(false)}
 dispose(){
  if(this.closed)return;this.closed=true
  for(const r of [...this.rocks,...this.crystals,...this.sceneryRocks])r.removeFromParent()
  this.ship?.removeFromParent();this.sky?.dispose();this.oldSky?.dispose();this.streaks.geometry.dispose();this.streaks.material.dispose()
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
  if(e.grade!=='miss'&&e.note.kind==='tap'){g.strokeStyle=c;g.lineWidth=2;g.beginPath();g.moveTo(bx,by);g.lineTo(cx+r*Math.cos(a),cy+r*Math.sin(a));g.stroke()}
  text(e.grade.toUpperCase(),cx,cy+r*.2,r*.13,c)
 }
 g.fillStyle='rgba(3,12,24,.72)';g.fillRect(0,0,w,h*.105);g.fillRect(0,h*.905,w,h*.095)
 text(f.name??'',w*.04,h*.055,r*.1,'#e6f7ff','left')
 text(s.score.toLocaleString(),w*.96,h*.06,r*.13,'#fff2ba','right')
 text('COMBO '+s.combo,cx,h*.94,r*.10,'#a9edff')
 text('護盾 '+s.shield+'%',w*.04,h*.94,r*.09,'#98efc6','left')
 text('閃避 '+s.evaded,w*.96,h*.94,r*.09,'#ffd4a5','right')
}
