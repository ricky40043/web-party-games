import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
function mesh(g:THREE.BufferGeometry,c:THREE.ColorRepresentation,x=0,y=0,z=0){
  const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:c,roughness:0.58,flatShading:true}))
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m
}
function box(w:number,h:number,d:number,c:THREE.ColorRepresentation,x=0,y=0,z=0){return mesh(new THREE.BoxGeometry(w,h,d),c,x,y,z)}
function ball(r:number,c:THREE.ColorRepresentation,x=0,y=0,z=0){return mesh(new THREE.SphereGeometry(r,16,10),c,x,y,z)}

const S=0.02
const wx=(x:number)=>(x-960)*S,wz=(y:number)=>(y-540)*S
function camera(){const c=new THREE.OrthographicCamera(-19.2,19.2,10.8,-10.8,0.1,100);c.position.set(0,45,0.001);c.up.set(0,0,-1);c.lookAt(0,0,0);return c}
function floor(x:number,y:number,w:number,h:number,c:THREE.ColorRepresentation){return box(w*S,0.18,h*S,c,wx(x+w/2),-0.06,wz(y+h/2))}
import { ARENA,HIGHLAND,DROP_ZONES,type RescueOpLogic,type RescueItem } from './logic'
interface House{x:number;y:number;w:number;h:number;roof:string}
interface ItemView{root:THREE.Group;animal:THREE.Group;crate:THREE.Group}
function itemView():ItemView{
  const root=new THREE.Group(),animal=new THREE.Group(),crate=new THREE.Group()
  animal.add(ball(0.30,0xe9ba83,0,0.3),ball(0.22,0xffd7a1,0,0.65,-0.15))
  for(const d of [-1,1])animal.add(ball(0.12,0x9c734f,d*0.18,0.82,-0.15),ball(0.045,0x252835,d*0.09,0.72,-0.35))
  crate.add(box(0.75,0.65,0.75,0xc78f4a,0,0.35),box(0.12,0.67,0.77,0xf4deaa,0,0.35),box(0.77,0.67,0.12,0xf4deaa,0,0.35))
  root.add(animal,crate);return {root,animal,crate}
}
export class RescueScene{
  readonly engine:three.PartyThreeEngine
  private cam=camera()
  private chars=new Map<string,three.PartyCharacter>()
  private items=new Map<number,ItemView>()
  private water:THREE.Mesh[]=[]
  private rotor:THREE.Group
  constructor(ctx:GameContext,houses:readonly House[],trees:readonly {x:number;y:number;r:number}[],L:RescueOpLogic){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0x1b4965,skyBottom:0x123347})
    this.engine.canvas.dataset.testid='rescue-op-3d'
    const s=this.engine.scene;s.add(floor(0,0,1920,1080,0x38647a),floor(ARENA.left,ARENA.top,ARENA.right-ARENA.left,ARENA.bottom-ARENA.top,0xa8d98b))
    s.add(floor(ARENA.left+8,465,ARENA.right-ARENA.left-16,56,0xe6dec8),floor(932,ARENA.top+8,56,ARENA.bottom-ARENA.top-16,0xe6dec8))
    houses.forEach(h=>{const x=wx(h.x+h.w/2),z=wz(h.y+h.h/2);s.add(box(h.w*S,0.62,h.h*S,0xf2dfc1,x,0.31,z));const r=mesh(new THREE.ConeGeometry(1,0.68,4),h.roof,x,0.95,z);r.rotation.y=Math.PI/4;r.scale.set(h.w*S/1.4,1,h.h*S/1.4);s.add(r)})
    trees.forEach(t=>{s.add(box(0.15,0.55,0.15,0x976c44,wx(t.x),0.28,wz(t.y)),ball(t.r*S,0x40916c,wx(t.x),0.8,wz(t.y)))})
    s.add(box(HIGHLAND.w*S,0.4,HIGHLAND.h*S,0x74c668,wx(HIGHLAND.x+HIGHLAND.w/2),0.15,wz(HIGHLAND.y+HIGHLAND.h/2)))
    DROP_ZONES.forEach(z=>{s.add(mesh(new THREE.CylinderGeometry(z.r*S,z.r*S,0.18,40),z.id==='helipad'?0x495057:0xd97706,wx(z.x),0.48,wz(z.y)));const rim=mesh(new THREE.TorusGeometry(z.r*S,0.07,8,48),0xffe066,wx(z.x),0.58,wz(z.y));rim.rotation.x=Math.PI/2;s.add(rim)})
    const h=DROP_ZONES[0];const heli=new THREE.Group();heli.position.set(wx(h.x),0.65,wz(h.y));heli.add(ball(0.66,0x47a9c7,0,0.48),box(0.25,0.25,1.35,0x47a9c7,0,0.45,0.9),ball(0.40,0x86dbef,0,0.52,-0.42))
    this.rotor=new THREE.Group();this.rotor.position.y=1.18;this.rotor.add(box(2.5,0.06,0.13,0x26384b),box(0.13,0.06,2.5,0x26384b));heli.add(this.rotor);s.add(heli)
    const z=DROP_ZONES[1];const tent=mesh(new THREE.ConeGeometry(1.12,1.6,4),0xffc359,wx(z.x),1.13,wz(z.y));tent.rotation.y=Math.PI/4;s.add(tent)
    L.floodZones.forEach(f=>{const m=box(f.w*S,0.20,f.h*S,0x2479b8,wx(f.x+f.w/2),0.45,wz(f.y+f.h/2));s.add(m);this.water.push(m)})
    ctx.players.forEach((p,i)=>{const ch=new three.PartyCharacter(p,i);ch.setLabelVisible(false);ch.root.scale.setScalar(0.55);s.add(ch.root);this.chars.set(p.id,ch)})
  }
  private showItem(v:ItemView,it:RescueItem,L:RescueOpLogic,now:number){
    v.root.visible=it.state!=='rescued';v.animal.visible=it.kind==='animal';v.crate.visible=it.kind==='supply'
    const carrier=it.carrierId?L.players.find(p=>p.id===it.carrierId):undefined
    v.root.position.set(wx(carrier?.x??it.x),carrier?1.65:0.18+Math.sin(now*4+it.bobPhase)*0.07,wz(carrier?carrier.y-carrier.r-24:it.y))
    v.root.rotation.y=now*0.6
  }
  update(dt:number,now:number,L:RescueOpLogic){
    this.rotor.rotation.y=now*8
    L.floodZones.forEach((f,i)=>{const m=this.water[i];m.visible=f.phase==='flooded';m.position.y=0.45+Math.sin(now*3+i)*0.035})
    L.items.forEach(it=>{let v=this.items.get(it.id);if(!v){v=itemView();this.items.set(it.id,v);this.engine.scene.add(v.root)}this.showItem(v,it,L,now)})
    L.players.forEach(p=>{const ch=this.chars.get(p.id);if(!ch)return;ch.root.position.set(wx(p.x),0.4,wz(p.y));if(Math.hypot(p.vx,p.vy)>5)ch.setFacing(Math.atan2(p.vx,p.vy));ch.setAnimation(now-p.washedAt<0.4?'hit':Math.hypot(p.vx,p.vy)>25?'run':'idle');ch.update(dt)})
    this.engine.renderer?.render(this.engine.scene,this.cam)
  }
  dispose(){this.engine.dispose()}
}
