import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'

function mesh(g:THREE.BufferGeometry,color:THREE.ColorRepresentation,x=0,y=0,z=0){
  const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color,roughness:0.58,flatShading:true}))
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m
}
function box(w:number,h:number,d:number,color:THREE.ColorRepresentation,x=0,y=0,z=0){
  return mesh(new THREE.BoxGeometry(w,h,d),color,x,y,z)
}
function sphere(r:number,color:THREE.ColorRepresentation,x=0,y=0,z=0){
  return mesh(new THREE.SphereGeometry(r,12,8),color,x,y,z)
}

const px=(x:number)=>(x-960)/100
const py=(y:number)=>(540-y)/100
function camera(){
  const c=new THREE.OrthographicCamera(-9.6,9.6,5.4,-5.4,0.1,100)
  c.position.set(0,0,30);c.lookAt(0,0,0);return c
}
import { CRATE_W,FALL_TIME,PLAT,PLAT_TOP,PLAT_BOTTOM,RAIL_Y,type CraneBlameLogic } from './logic'
const HANG_Y=RAIL_Y+150
const GROUND_Y=(PLAT_TOP+PLAT_BOTTOM)/2-60+20
function crate(){
  const root=new THREE.Group()
  root.add(box(CRATE_W/100,1.2,0.8,0xc68d53))
  for(const x of [-0.94,0.94])root.add(box(0.12,1.18,0.08,0x8b582d,x,0,0.44))
  for(const y of [-0.53,0.53])root.add(box(2.02,0.13,0.08,0x8b582d,0,y,0.44))
  for(const a of [-0.49,0.49]){const b=box(2.15,0.12,0.08,0x966437,0,0,0.45);b.rotation.z=a;root.add(b)}
  return root
}
/** 實景街道的光很亮，會把箱子、吊車和地面洗成一片米白；加深才會比背景醒目。 */
function deepen(o:THREE.Object3D){
  o.traverse(n=>{
    if(!(n instanceof THREE.Mesh)||!(n.material instanceof THREE.MeshStandardMaterial))return
    const hsl={h:0,s:0,l:0};n.material.color.getHSL(hsl,THREE.SRGBColorSpace)
    n.material.color.setHSL(hsl.h,Math.min(1,hsl.s*1.15),hsl.l*0.66,THREE.SRGBColorSpace)
  })
}
interface Worker{ch:three.PartyCharacter;hat:THREE.Mesh}
export class CraneScene{
  readonly engine:three.PartyThreeEngine
  private cam=camera()
  private workers=new Map<string,Worker>()
  private hook=new THREE.Group()
  private cabin:THREE.Mesh
  private hanging=crate()
  private crates:THREE.Group[]=[]
  private props=new THREE.Group()
  private deepened=false
  constructor(private ctx:GameContext){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0x6ec6ff,skyBottom:0xffe8b0})
    this.engine.useFlatBackdrop({theme:'city',photoSky:true,eye:[0,7,26],look:[0,7.5,0],radius:20})
    this.engine.canvas.dataset.testid='crane-blame-3d'
    const s=this.props;this.engine.scene.add(s)
    for(let i=0;i<12;i++){
      const h=(120+(i*97)%200)/100
      const x=px(i*170+45),y=py(PLAT_TOP)+h/2
      const tower=box(1.3,h,0.65,0x91aec7,x,y,-2.8);tower.userData.classicOnly=true;s.add(tower)
      for(let j=0;j<Math.floor(h/0.45);j++){const pane=box(0.85,0.14,0.04,0xbfd6e4,x,py(PLAT_TOP)+0.3+j*0.45,-2.45);pane.userData.classicOnly=true;s.add(pane)}
    }
    const w=(PLAT.right-PLAT.left)/100
    s.add(box(w,(PLAT_BOTTOM-PLAT_TOP)/100,0.55,0x9ba6b3,0,py((PLAT_TOP+PLAT_BOTTOM)/2),-0.6))
    s.add(box(w,0.6,0.8,0x536373,0,py(PLAT_BOTTOM+66),-0.3))
    s.add(box(w,0.36,0.75,0xffce40,0,py(PLAT_BOTTOM+18),-0.2))
    for(let x=PLAT.left+18;x<PLAT.right-15;x+=60){const b=box(0.26,0.36,0.025,0x25292f,px(x),py(PLAT_BOTTOM+18),0.19);b.rotation.z=-0.5;s.add(b)}
    for(const x of [-9.0,9.0])s.add(box(0.34,(PLAT_TOP-RAIL_Y+200)/100,0.6,0xf2a01f,x,py((RAIL_Y+PLAT_TOP+200)/2),-0.2))
    for(const y of [-0.22,0.22])s.add(box(18.4,0.12,0.58,0xffb536,0,py(RAIL_Y)+y,0))
    for(let i=0;i<30;i++){
      const b=box(0.73,0.085,0.27,0xc97715,-8.9+i*0.60,py(RAIL_Y),0.07);b.rotation.z=i%2?0.58:-0.58;s.add(b)
    }
    this.hook.position.y=py(RAIL_Y)
    this.hook.add(box(1.4,0.7,0.68,0xffd23f,0,0.25,0.3))
    this.cabin=box(0.72,0.40,0.08,0x83bad1,0,0.26,0.68);this.hook.add(this.cabin)
    this.hook.add(box(0.035,0.84,0.035,0x343840,0,-0.46,0.36))
    this.hanging.position.set(0,py(HANG_Y)-py(RAIL_Y),0.5);this.hook.add(this.hanging);s.add(this.hook)
    ctx.players.forEach((p,i)=>{
      const ch=new three.PartyCharacter(p,i);ch.setLabelVisible(false);ch.root.scale.setScalar(0.62);this.engine.scene.add(ch.root)
      const hat=sphere(0.36,0xffd23f);hat.scale.y=0.42;this.engine.scene.add(hat);this.workers.set(p.id,{ch,hat})
    })
  }
  update(dt:number,now:number,logic:CraneBlameLogic){
    if(!this.deepened&&this.engine.flat?.ready){this.deepened=true;deepen(this.props);this.crates.forEach(deepen)}
    this.hook.visible=!!logic.segment;this.hook.position.x=px(logic.hookX)
    const p=this.ctx.player(logic.hunterId()??'')
    ;(this.cabin.material as THREE.MeshStandardMaterial).color.set(p?.hex??'#83bad1')
    this.hanging.visible=logic.canDrop(now)
    this.workers.forEach(({ch,hat},id)=>{
      const r=logic.runners.get(id);ch.root.visible=hat.visible=!!r;if(!r)return
      const y=PLAT_TOP+45+r.lane*(PLAT_BOTTOM-PLAT_TOP-90)
      ch.root.position.set(px(r.x),py(y+34),0.65+r.lane*0.1)
      if(Math.abs(r.vx)>5)ch.setFacing(r.vx>0?Math.PI/2:-Math.PI/2)
      ch.setAnimation(now<r.stunUntil?'hit':Math.abs(r.vx)>25?'run':'idle');ch.update(dt)
      hat.position.set(px(r.x),py(y+34)+1.14,0.9+r.lane*0.1)
    })
    while(this.crates.length<logic.crates.length){const v=crate();if(this.deepened)deepen(v);this.engine.scene.add(v);this.crates.push(v)}
    this.crates.forEach((v,i)=>{
      const c=logic.crates[i];v.visible=!!c;if(!c)return
      const k=Math.max(0,Math.min(1,(now-c.dropAt)/FALL_TIME))
      v.position.set(px(c.x),py(HANG_Y+(GROUND_Y-HANG_Y)*k*k),1.0)
      v.scale.setScalar(c.landed?Math.max(0,1-(now-c.landAt)/0.8):1)
    })
    this.engine.renderFlat(this.cam)
  }
  dispose(){this.engine.dispose()}
}
