import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'

function mesh(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, x=0,y=0,z=0) {
  const m=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:0.55,flatShading:true}))
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true
  return m
}
function box(w:number,h:number,d:number,color:THREE.ColorRepresentation,x=0,y=0,z=0){
  return mesh(new THREE.BoxGeometry(w,h,d),color,x,y,z)
}
import { BASE_ANGLES,BASE_HALF,CARRY_MAX,CX,CY,DISC_R,ITEM_R,type TurntableLogic,type ItemKind } from './logic'

const S=0.02,R=DISC_R*S
const wx=(x:number)=>(x-960)*S
const wz=(y:number)=>(y-540)*S
function starGeometry(){
  const s=new THREE.Shape()
  for(let i=0;i<10;i++){
    const a=Math.PI/2+i*Math.PI/5,r=i%2?0.18:0.42
    if(i===0)s.moveTo(Math.cos(a)*r,Math.sin(a)*r)
    else s.lineTo(Math.cos(a)*r,Math.sin(a)*r)
  }
  s.closePath()
  return new THREE.ExtrudeGeometry(s,{depth:0.18,bevelEnabled:true,bevelSize:0.045,bevelThickness:0.035,bevelSegments:1,steps:1})
}
interface Treasure {root:THREE.Group;star:THREE.Mesh;gem:THREE.Mesh}
interface PlayerView {ch:three.PartyCharacter;shield:THREE.Mesh;ring:THREE.Mesh;carry:Treasure[]}
function treasure():Treasure{
  const root=new THREE.Group()
  const star=mesh(starGeometry(),0xffcc38)
  const gem=mesh(new THREE.OctahedronGeometry(0.43,0),0x38cfff)
  root.add(star,gem)
  return {root,star,gem}
}
function showTreasure(t:Treasure,kind:ItemKind){t.star.visible=kind==='star';t.gem.visible=kind==='gem'}

/** 盤面旋轉及世界座標直接取自既有 logic；玩家、寶物不重複套用旋轉。 */
export class TurntableScene {
  readonly engine:three.PartyThreeEngine
  private camera=new THREE.OrthographicCamera(-19.2,19.2,10.8,-10.8,0.1,100)
  private disc=new THREE.Group()
  private arrows:THREE.Group[]=[]
  private items:Treasure[]=[]
  private players=new Map<string,PlayerView>()
  constructor(ctx:GameContext,logic:TurntableLogic){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0xffe5b4,skyBottom:0xffb4a2})
    this.engine.canvas.dataset.testid='turntable-3d'
    this.camera.position.set(0,40,0.001);this.camera.up.set(0,0,-1);this.camera.lookAt(0,0,0)
    const scene=this.engine.scene
    scene.add(box(45,0.25,26,0xd58f72,0,-0.8))
    this.disc.position.set(wx(CX),0,wz(CY))
    this.disc.add(mesh(new THREE.CylinderGeometry(R,R,0.6,64),0xbb6b22,0,-0.35))
    for(let k=0;k<12;k++){
      const slice=mesh(new THREE.CylinderGeometry(R,R,0.12,12,1,false,Math.PI/2-(k+1)*Math.PI/6,Math.PI/6),k%2?0xffefb9:0xf5c967,0,0)
      this.disc.add(slice)
    }
    for(const rr of [R*0.35,R*0.7,R]){
      const ring=mesh(new THREE.TorusGeometry(rr,rr===R?0.10:0.045,6,80),0xbf7b2f,0,0.095)
      ring.rotation.x=Math.PI/2;this.disc.add(ring)
    }
    this.disc.add(mesh(new THREE.CylinderGeometry(0.65,0.65,0.2,18),0xba7328,0,0.1))
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4,g=new THREE.Group()
      g.position.set(Math.cos(a)*(R-0.5),0.17,Math.sin(a)*(R-0.5))
      const tip=mesh(new THREE.ConeGeometry(0.16,0.42,6),0xc27b2d,0.13,0)
      tip.rotation.z=-Math.PI/2;g.add(tip);this.disc.add(g);this.arrows.push(g)
    }
    scene.add(this.disc)
    logic.teams.forEach((t,i)=>{
      const a=BASE_ANGLES[i]
      const base=mesh(new THREE.RingGeometry(R-0.12,R+1.4,28,1,a-BASE_HALF,BASE_HALF*2),t.color,wx(CX),0.14,wz(CY))
      base.rotation.x=Math.PI/2;(base.material as THREE.MeshStandardMaterial).side=THREE.DoubleSide
      scene.add(base)
      const bx=wx(CX)+Math.cos(a)*(R+2.4),bz=wz(CY)+Math.sin(a)*(R+2.4)
      scene.add(box(1.35,0.85,1.2,t.color,bx,0.45,bz))
      const roof=mesh(new THREE.ConeGeometry(1.1,0.65,4),0xf8e0b1,bx,1.2,bz)
      roof.rotation.y=Math.PI/4;scene.add(roof)
    })
    for(let i=0;i<logic.itemTarget();i++){
      const t=treasure();scene.add(t.root);this.items.push(t)
    }
    ctx.players.forEach((p,i)=>{
      const r=logic.runners.get(p.id);if(!r)return
      const ch=new three.PartyCharacter(p,i);ch.root.scale.setScalar(0.6);ch.setLabelVisible(false)
      scene.add(ch.root)
      const ring=mesh(new THREE.TorusGeometry(r.body.r*S+0.11,0.07,8,24),logic.teams[r.team].color)
      ring.rotation.x=Math.PI/2;scene.add(ring)
      const shield=mesh(new THREE.TorusGeometry(r.body.r*S+0.24,0.045,6,24),0xffffff)
      shield.rotation.x=Math.PI/2;scene.add(shield)
      const carry:Treasure[]=[]
      for(let k=0;k<CARRY_MAX;k++){const t=treasure();t.root.scale.setScalar(0.48);scene.add(t.root);carry.push(t)}
      this.players.set(p.id,{ch,ring,shield,carry})
    })
  }
  update(dt:number,now:number,logic:TurntableLogic){
    this.disc.rotation.y=-logic.angle
    this.arrows.forEach((g,i)=>{g.rotation.y=-(i*Math.PI/4+(logic.omega>=0?Math.PI/2:-Math.PI/2))})
    // Item count is usually fixed, but grow pool if dropped items temporarily exceed target.
    while(this.items.length<logic.items.length){const t=treasure();this.engine.scene.add(t.root);this.items.push(t)}
    this.items.forEach((t,i)=>{
      const it=logic.items[i];t.root.visible=!!it;if(!it)return
      showTreasure(t,it.kind);t.root.position.set(wx(it.x),0.44+Math.sin(now*4+i)*0.08,wz(it.y))
      t.root.rotation.set(-Math.PI/2,0,now*2+i)
      t.root.scale.setScalar(Math.max(0.4,Math.min(1,(now-it.spawnedAt)*2.4+0.4))*ITEM_R/22)
      if(it.lockOwner&&now<it.lockUntil)t.root.visible=Math.floor(now*12)%2===0
    })
    this.players.forEach((v,id)=>{
      const r=logic.runners.get(id);if(!r)return
      const x=wx(r.body.x),z=wz(r.body.y),speed=Math.hypot(r.body.vx,r.body.vy)
      v.ch.root.position.set(x,0.10,z)
      if(speed>5)v.ch.setFacing(Math.atan2(r.body.vx,r.body.vy))
      v.ch.setAnimation(speed>30?'run':'idle',Math.max(0.8,speed/180));v.ch.update(dt)
      v.ring.position.set(x,0.14,z)
      v.shield.position.set(x,0.22,z);v.shield.visible=now<r.shieldUntil&&Math.floor(now*12)%2===0
      v.carry.forEach((t,k)=>{
        const item=r.carry[k];t.root.visible=!!item;if(!item)return
        showTreasure(t,item.kind);t.root.position.set(x+(k-(r.carry.length-1)/2)*0.40,1.6,z-0.72)
        t.root.rotation.set(-Math.PI/2,0,now)
      })
    })
    this.engine.renderer?.render(this.engine.scene,this.camera)
  }
  dispose(){this.engine.dispose()}
}
