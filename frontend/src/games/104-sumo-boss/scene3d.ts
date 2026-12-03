import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
function mesh(g:THREE.BufferGeometry,c:THREE.ColorRepresentation,x=0,y=0,z=0){
  const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:c,roughness:0.62,flatShading:true}))
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m
}
function box(w:number,h:number,d:number,c:THREE.ColorRepresentation,x=0,y=0,z=0){return mesh(new THREE.BoxGeometry(w,h,d),c,x,y,z)}
function ball(r:number,c:THREE.ColorRepresentation,x=0,y=0,z=0){return mesh(new THREE.SphereGeometry(r,16,10),c,x,y,z)}
function oval(r:number,c:THREE.ColorRepresentation,x:number,y:number,z:number,sx:number,sy:number,sz:number){const m=ball(r,c,x,y,z);m.scale.set(sx,sy,sz);return m}

const S=0.02
const wx=(x:number)=>(x-960)*S,wz=(y:number)=>(y-540)*S
function camera(){const c=new THREE.OrthographicCamera(-19.2,19.2,10.8,-10.8,0.1,100);c.position.set(0,45,0.001);c.up.set(0,0,-1);c.lookAt(0,0,0);return c}
function ring(r:number,c:THREE.ColorRepresentation){const m=mesh(new THREE.TorusGeometry(r,0.065,6,48),c);m.rotation.x=Math.PI/2;return m}
function floor(x:number,y:number,w:number,h:number,c:THREE.ColorRepresentation){return box(w*S,0.18,h*S,c,wx(x+w/2),-0.06,wz(y+h/2))}
import { CX,CY,RING_R,BOSS_R,type SumoBossLogic } from './logic'
export class SumoScene{
  readonly engine:three.PartyThreeEngine
  private cam=camera()
  private boss=new THREE.Group()
  private chars=new Map<string,three.PartyCharacter>()
  private edge:THREE.Mesh
  constructor(ctx:GameContext){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0xffb36b,skyBottom:0xc96a3a})
    this.engine.canvas.dataset.testid='sumo-boss-3d'
    const s=this.engine.scene,R=RING_R*S,z=wz(CY)
    s.add(floor(0,0,1920,1080,0xc88e55),box((RING_R+70)*S*2,0.60,(RING_R+50)*S*2,0xa8733c,0,-0.22,z))
    s.add(mesh(new THREE.CylinderGeometry(R,R,0.25,80),0xe8c48f,0,0.17,z))
    this.edge=ring(R,0xf2e1b0);this.edge.position.set(0,0.37,z);s.add(this.edge)
    for(let i=0;i<48;i++){const a=i*Math.PI*2/48,m=box(0.34,0.08,0.15,0xa77740,Math.cos(a)*R,0.38,z+Math.sin(a)*R);m.rotation.y=-a;s.add(m)}
    for(const x of [-0.8,0.8])s.add(box(0.24,0.02,2.4,0xffffff,x,0.32,z))
    const r=BOSS_R*S
    this.boss.add(oval(r,0xf2b887,0,1.0,0,0.91,0.68,0.84))
    this.boss.add(oval(r,0x58367c,0,0.44,0,0.86,0.25,0.8),ball(0.83,0xf2b887,0,2.0,-0.45))
    this.boss.add(ball(0.38,0x282030,0,2.74,-0.43),box(0.7,0.24,0.75,0x282030,0,2.47,-0.43))
    for(const d of [-1,1]){
      this.boss.add(oval(0.70,0xeaa778,d*1.51,1.0,-0.10,0.9,0.8,0.9),oval(0.47,0xf0b280,d*0.72,0.25,0.15,1,0.58,1.1),ball(0.10,0x34263b,d*0.27,2.36,-0.86))
    }
    s.add(this.boss)
    ctx.players.forEach((p,i)=>{const ch=new three.PartyCharacter(p,i);ch.setLabelVisible(false);ch.root.scale.setScalar(0.69);s.add(ch.root);this.chars.set(p.id,ch)})
  }
  update(dt:number,now:number,L:SumoBossLogic){
    const b=L.boss
    this.boss.position.set(wx(b.x),0.31,wz(b.y));this.boss.rotation.y=Math.atan2(-b.dirX,-b.dirY)
    this.boss.rotation.z=b.state==='out'?Math.min(1,b.t*2):b.state==='windup'?Math.sin(now*35)*0.08:0
    this.boss.scale.set(1,b.state==='recover'?0.85:1,1)
    ;(this.edge.material as THREE.MeshStandardMaterial).color.set(L.danger()>0.75?0xff6255:0xf2e1b0)
    this.chars.forEach((ch,id)=>{const w=L.wrestlers.get(id)!;ch.root.visible=!w.out&&(w.invuln<=0||Math.floor(now*12)%2!==0)
      ch.root.position.set(wx(w.x),0.31,wz(w.y));if(Math.hypot(w.vx,w.vy)>5)ch.setFacing(Math.atan2(w.vx,w.vy))
      ch.setAnimation(w.daze>0?'hit':Math.hypot(w.vx,w.vy)>30?'run':'idle');ch.update(dt)
    })
    this.engine.renderer?.render(this.engine.scene,this.cam)
  }
  dispose(){this.engine.dispose()}
}
