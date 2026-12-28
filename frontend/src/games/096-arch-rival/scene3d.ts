import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'

function mesh(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, x=0,y=0,z=0) {
  const m=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:0.56,flatShading:true}))
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true
  return m
}
function box(w:number,h:number,d:number,color:THREE.ColorRepresentation,x=0,y=0,z=0){
  return mesh(new THREE.BoxGeometry(w,h,d),color,x,y,z)
}
import { ArchRivalLogic,HALF } from './logic'

const CX=960,CY=600,GROUND=1010
const px=(x:number)=>(x-960)/100
const py=(y:number)=>(540-y)/100
type FallFx={id:string;x:number;y:number;at:number;side:number}

/** 正面 3D 場景，橋體角度及站位直接對應一維物理座標。 */
export class ArchScene {
  readonly engine:three.PartyThreeEngine
  private camera=new THREE.OrthographicCamera(-9.6,9.6,5.4,-5.4,0.1,100)
  private bridge=new THREE.Group()
  private posts:THREE.Group[]=[]
  private chars=new Map<string,three.PartyCharacter>()
  private water:THREE.Mesh[]=[]
  private splashes:THREE.Mesh[]=[]
  constructor(ctx:GameContext){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0x7fd3ff,skyBottom:0xd9f3ff})
    this.engine.useFlatBackdrop({theme:'meadow',radius:26})
    this.engine.canvas.dataset.testid='arch-rival-3d'
    this.camera.position.set(0,0,30);this.camera.lookAt(0,0,0)
    const scene=this.engine.scene
    for(let i=0;i<8;i++){
      const hill=mesh(new THREE.ConeGeometry(2.7,4.1+(i%3)*0.55,5),i%2?0x92bd82:0x78a78d,-10+i*2.8,py(900),-2.8)
      hill.scale.z=0.5;hill.userData.classicOnly=true;scene.add(hill)
    }
    scene.add(box(20,0.75,3,0x3aa0e8,0,py(1047),0))
    for(let i=0;i<16;i++){
      const wave=box(0.55,0.035,0.05,0xc3edff,-9.6+i*1.2,py(1034),1.55)
      scene.add(wave);this.water.push(wave)
    }
    const half=(HALF+40)/100
    this.bridge.position.set(px(CX),py(CY),0)
    this.bridge.add(box(half*2,0.28,1.5,0xd99b5a,0,-0.08))
    for(let x=-HALF;x<HALF;x+=60){
      this.bridge.add(box(0.045,0.04,1.5,0x925b31,x/100,0.075))
    }
    for(const z of [-0.65,0.65]){
      const pts:THREE.Vector3[]=[]
      for(let i=0;i<=32;i++){const x=-half+2*half*i/32;pts.push(new THREE.Vector3(x,-0.20-0.86*(1-(x/half)**2),z))}
      this.bridge.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),40,0.085,8,false),0x8b572d))
      for(let x=-HALF;x<=HALF;x+=90){
        const h=0.16+0.86*(1-(x/100/half)**2)
        this.bridge.add(box(0.075,h,0.08,0x9b6539,x/100,-h/2,z))
      }
    }
    for(const side of [-1,1])this.bridge.add(box(0.38,0.09,1.52,0xff5050,side*(HALF/100+0.20),0.105))
    scene.add(this.bridge)
    for(let i=0;i<2;i++){
      const root=new THREE.Group()
      root.add(box(0.58,1,0.94,0xa7744a,0,0.5))
      for(let j=0;j<5;j++)root.add(box(0.62,0.025,0.98,0x815333,0,j/5))
      scene.add(root);this.posts.push(root)
    }
    ctx.players.forEach((p,i)=>{
      const ch=new three.PartyCharacter(p,i);ch.root.scale.setScalar(0.82);ch.setLabelVisible(false);ch.root.visible=false
      scene.add(ch.root);this.chars.set(p.id,ch)
      const splash=mesh(new THREE.TorusGeometry(0.22,0.055,6,16),0x92e8ff)
      splash.visible=false;scene.add(splash);this.splashes.push(splash)
    })
  }
  update(dt:number,now:number,logic:ArchRivalLogic,falls:FallFx[]){
    const angle=logic.angle
    this.bridge.rotation.z=-angle
    this.posts.forEach((p,i)=>{
      const end=ArchRivalLogic.toScreen((i===0?-1:1)*(HALF+40),angle,CX,CY)
      p.position.set(px(end.x),py(GROUND),0)
      p.scale.y=Math.max(0.06,(GROUND-end.y-10)/100)
    })
    this.water.forEach((w,i)=>{w.position.x=-9.6+((i*1.2+now*0.6)%19.2);w.scale.x=0.75+0.25*Math.sin(now*3+i)})
    this.chars.forEach(ch=>{ch.root.visible=false})
    logic.walkers.forEach(w=>{
      if(!w.alive)return
      const ch=this.chars.get(w.id);if(!ch)return
      const p=ArchRivalLogic.toScreen(w.s,angle,CX,CY)
      ch.root.visible=true;ch.root.position.set(px(p.x),py(p.y)+0.12,0.8)
      ch.root.rotation.z=-angle*0.38
      if(Math.abs(w.v)>15)ch.setFacing(w.v>0?Math.PI/2:-Math.PI/2)
      ch.setAnimation(Math.abs(w.v)>35?'run':'idle',Math.max(0.8,Math.abs(w.v)/220));ch.update(dt)
    })
    this.splashes.forEach(s=>{s.visible=false})
    falls.forEach((f,i)=>{
      const t=now-f.at,ch=this.chars.get(f.id);if(!ch||t<0||t>1.6)return
      const x=f.x+f.side*160*t,y=f.y-40+900*t*t-200*t
      if(y<GROUND+40){
        ch.root.visible=true;ch.root.position.set(px(x),py(y)-0.45,0.9);ch.root.rotation.z=f.side*t*2
        ch.setAnimation('fall');ch.update(dt)
      }else{
        const splash=this.splashes[i];if(splash){splash.visible=true;splash.position.set(px(x),py(GROUND)+0.06,1.7);splash.scale.setScalar(1+Math.min(2,t))}
      }
    })
    this.engine.renderFlat(this.camera)
  }
  dispose(){this.engine.dispose()}
}
