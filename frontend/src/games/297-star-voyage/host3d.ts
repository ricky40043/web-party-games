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
 private camera=new THREE.PerspectiveCamera(50,1,.1,200)
 private assets=new StaticPropLibrary()
 private rocks:THREE.Group[]=[]
 private crystals:THREE.Group[]=[]
 private ship:THREE.Group|null=null
 private sky:THREE.Texture|null=null
 private ready=false
 private closed=false
 private width=1
 private height=1
 constructor(private stage:HTMLElement,private phone=false){
  this.canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;display:block'
  this.canvas.dataset.testid=phone?'voyage-phone-3d':'voyage-host-3d'
  this.canvas.style.pointerEvents='none'
  this.canvas.dataset.assetStatus='loading'
  stage.append(this.canvas)
  this.scene.background=new THREE.Color(0x070e22)
  this.camera.position.set(0,0,0);this.camera.lookAt(0,0,-1)
  this.scene.add(new THREE.HemisphereLight(0xc1e2ff,0x182039,1.5))
  const key=new THREE.DirectionalLight(0xffe6c9,3);key.position.set(-3,5,2);this.scene.add(key)
  const rim=new THREE.DirectionalLight(0x72c7ff,2);rim.position.set(4,-1,-5);this.scene.add(rim)
  this.scene.add(this.assets.root)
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
  const results=await Promise.allSettled([
   this.assets.place(VOYAGE_MODEL_IDS[0],positions),
   this.assets.place(VOYAGE_MODEL_IDS[1],[{x:0,y:0,z:0,height:1}]),
   this.assets.place(VOYAGE_MODEL_IDS[2],positions),
   new THREE.TextureLoader().loadAsync('/game-assets/rhythm-kenney/sky.png').then(tex=>{
    if(this.closed){tex.dispose();return}
    tex.colorSpace=THREE.SRGBColorSpace;tex.mapping=THREE.EquirectangularReflectionMapping
    this.sky=tex;this.scene.background=tex
   })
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
   const obj=results[1].value.children[0];obj.position.y=-.5
   this.ship.add(obj);this.scene.add(this.ship)
  }
  if(results[2].status==='fulfilled')pool(results[2].value,this.crystals)
  this.ready=results.every(r=>r.status==='fulfilled')
  this.canvas.dataset.assetIds=VOYAGE_MODEL_IDS.filter((_,i)=>results[i].status==='fulfilled').join(',')+(this.sky?',rhythm.sky':'')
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
    const size=r*(n.kind==='avoid'?.40:n.kind==='tap'?.19:.11)*(.28+.72*p)
    object.scale.setScalar(size/h*2*z*tan)
    object.rotation.set(f.song*.001+n.id,n.id*.7+f.song*.0008,n.id*.43)
   })
  }
  placePool(this.rocks,active.filter(n=>n.kind==='tap'||n.kind==='avoid'))
  placePool(this.crystals,active.filter(n=>n.kind!=='tap'&&n.kind!=='avoid'))
  if(this.ship){
   const bank=Math.sin(f.roll*rad),z=4
   this.ship.position.copy(project(cx+bank*r*.28,cy+r*.56,z))
   // Tilt the original racer model to show its top and tail from the chase camera.
   this.ship.rotation.set(.40,Math.PI,bank*.55)
   this.ship.scale.setScalar(r*.22/h*2*z*tan)
  }
  this.scene.backgroundRotation.set(0,f.song*.000025,-f.roll*rad*.25)
  renderer.render(this.scene,this.camera)
 }
 end(){this.renderer?.setScissorTest(false)}
 dispose(){
  if(this.closed)return;this.closed=true
  for(const r of [...this.rocks,...this.crystals])r.removeFromParent()
  this.ship?.removeFromParent();this.sky?.dispose()
  this.assets.dispose();this.scene.clear()
  this.renderer?.dispose();this.renderer?.forceContextLoss();this.canvas.remove()
 }
}

/** Screen-space rhythm indicators and text are HUD, not physical scenery. */
export function drawVoyageHostHud(g:CanvasRenderingContext2D,w:number,h:number,f:SpaceFrame){
 const {cx,cy,r}=geometry(w,h),s=stats(f.notes,f.judged)
 const text=(v:string,x:number,y:number,size:number,color='#fff',align:CanvasTextAlign='center')=>{g.font='800 '+Math.max(10,size)+'px system-ui,sans-serif';g.textAlign=align;g.textBaseline='middle';g.fillStyle=color;g.fillText(v,x,y)}
 const circle=(x:number,y:number,size:number,color:string,lw:number)=>{g.beginPath();g.arc(x,y,size,0,Math.PI*2);g.strokeStyle=color;g.lineWidth=lw;g.stroke()}
 circle(cx,cy,r,'#a7ddff99',1.5)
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
  if(n.kind==='avoid')text('閃避',px,py-r*.18,r*.10,c)
 }
 // Screen-space origin of the ship's hit effect.
 const bx=cx+Math.sin(f.roll*rad)*r*.28,by=cy+r*.56

 if(f.effect&&f.song-f.effect.at<460&&f.song>=f.effect.at){
  const e=f.effect,c=e.grade==='miss'?'#ff907f':'#fff1ab',a=wrap(e.note.angle-f.roll)*rad
  if(e.grade!=='miss'&&e.note.kind==='tap'){g.strokeStyle=c;g.lineWidth=2;g.beginPath();g.moveTo(bx,by);g.lineTo(cx+r*Math.cos(a),cy+r*Math.sin(a));g.stroke()}
  text(e.grade.toUpperCase(),cx,cy+r*.2,r*.13,c)
 }
 text(f.name??'',w*.04,h*.06,r*.1,'#e6f7ff','left')
 text(s.score.toLocaleString(),w*.96,h*.06,r*.13,'#fff2ba','right')
 text('COMBO '+s.combo,cx,h*.94,r*.10,'#a9edff')
 text('護盾 '+s.shield+'%',w*.04,h*.94,r*.09,'#98efc6','left')
 text('閃避 '+s.evaded,w*.96,h*.94,r*.09,'#ffd4a5','right')
}
