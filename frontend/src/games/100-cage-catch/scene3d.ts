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

const S=0.02
const wx=(x:number)=>(x-960)*S
const wz=(y:number)=>(y-540)*S
function camera(){
  const c=new THREE.OrthographicCamera(-19.2,19.2,10.8,-10.8,0.1,100)
  c.position.set(0,45,0.001);c.up.set(0,0,-1);c.lookAt(0,0,0);return c
}
import { ARENA,CAGE_R,DROP_TIME,RETRACT_TIME,type CageCatchLogic } from './logic'
export function cageHeight(now:number,dropAt:number,landAt:number,landed:boolean){
  const k=landed?Math.min(1,Math.max(0,(now-landAt)/RETRACT_TIME)):Math.min(1,Math.max(0,(now-dropAt)/DROP_TIME))
  return landed?Math.max(0,(k-0.6)/0.4)*5:(1-k*k)*5
}
export class CageScene{
  readonly engine:three.PartyThreeEngine
  private cam=camera()
  private chars=new Map<string,three.PartyCharacter>()
  private cage=new THREE.Group()
  private cable:THREE.Mesh
  constructor(ctx:GameContext){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0xffb4a2,skyBottom:0xe5989b})
    this.engine.canvas.dataset.testid='cage-catch-3d'
    const s=this.engine.scene,w=ARENA.right-ARENA.left,h=ARENA.bottom-ARENA.top
    s.add(box(40,0.45,23,0xdba0a6,0,-0.5))
    s.add(box(w*S+0.4,0.30,h*S+0.4,0x6d597a,wx((ARENA.left+ARENA.right)/2),-0.15,wz((ARENA.top+ARENA.bottom)/2)))
    for(let y=ARENA.top;y<ARENA.bottom;y+=92)for(let x=ARENA.left;x<ARENA.right;x+=92){
      const ww=Math.min(92,ARENA.right-x),hh=Math.min(92,ARENA.bottom-y)
      const odd=(Math.round((x-ARENA.left)/92)+Math.round((y-ARENA.top)/92))%2
      s.add(box(ww*S-0.025,0.09,hh*S-0.025,odd?0xfff1c1:0xffe08a,wx(x+ww/2),0.035,wz(y+hh/2)))
    }
    s.add(box(5.4,0.22,h*S,0xb897b8,wx(1755),0,wz((ARENA.top+ARENA.bottom)/2)))
    ctx.players.forEach((p,i)=>{
      const ch=new three.PartyCharacter(p,i);ch.setLabelVisible(false);ch.root.scale.setScalar(0.58);s.add(ch.root);this.chars.set(p.id,ch)
    })
    const r=CAGE_R*S
    for(const y of [0.06,1.9]){
      const ring=mesh(new THREE.TorusGeometry(r,0.105,8,48),0x9a61d0,0,y)
      ring.rotation.x=Math.PI/2;this.cage.add(ring)
    }
    for(let i=0;i<16;i++){
      const a=i*Math.PI/8,x=Math.cos(a)*r,z=Math.sin(a)*r
      this.cage.add(mesh(new THREE.CylinderGeometry(0.055,0.055,1.85,6),0x7446a4,x,0.98,z))
      const spoke=box(r,0.075,0.075,0x9255c7,x/2,1.9,z/2);spoke.rotation.y=-a;this.cage.add(spoke)
    }
    this.cage.add(sphere(0.32,0xffd166,0,2.06))
    this.cable=mesh(new THREE.CylinderGeometry(0.045,0.045,1,6),0x54415e)
    s.add(this.cage,this.cable)
  }
  update(dt:number,now:number,logic:CageCatchLogic){
    this.chars.forEach((ch,id)=>{
      const r=logic.runners.get(id);ch.root.visible=!!r&&r.caughtAt===null
      if(!r||!ch.root.visible)return
      ch.root.position.set(wx(r.x),0.11,wz(r.y))
      const speed=Math.hypot(r.vx,r.vy);if(speed>5)ch.setFacing(Math.atan2(r.vx,r.vy))
      ch.setAnimation(speed>25?'run':'idle');ch.update(dt)
    })
    const c=logic.cage;this.cage.visible=this.cable.visible=!!c&&now<c.readyAt
    if(c&&this.cage.visible){
      // 真實吊籠只沿高度移動；捕捉半徑固定，預警圈仍由原 HUD 顯示。
      const height=cageHeight(now,c.dropAt,c.landAt,c.landed)
      this.cage.position.set(wx(c.x),height+0.14,wz(c.y))
      const bottom=height+0.14+2.06+0.32,top=10
      this.cable.position.set(wx(c.x),(top+bottom)/2,wz(c.y));this.cable.scale.y=Math.max(0.1,top-bottom)
    }
    this.engine.renderer?.render(this.engine.scene,this.cam)
  }
  dispose(){this.engine.dispose()}
}
