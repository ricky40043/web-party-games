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
import { FIELD,BOSS_R,JUMP_TIME,NEEDLE_R,type StingerStompLogic } from './logic'
export class BeeScene{
  readonly engine:three.PartyThreeEngine
  private cam=camera()
  private bee=new THREE.Group()
  private wings:THREE.Mesh[]=[]
  private heroes=new Map<string,three.PartyCharacter>()
  private needles:THREE.Mesh[]=[]
  private shadow:THREE.Mesh
  constructor(ctx:GameContext,flowers:{x:number;y:number;c:string;s:number}[]){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0x8fd16a,skyBottom:0x5aa944})
    this.engine.canvas.dataset.testid='stinger-stomp-3d'
    const s=this.engine.scene
    s.add(box(40,0.4,23,0x568f42,0,-0.5),floor(FIELD.left,FIELD.top,FIELD.right-FIELD.left,FIELD.bottom-FIELD.top,0x87c960))
    flowers.forEach(f=>{
      const r=f.s*S
      for(let k=0;k<5;k++){const a=k*Math.PI*2/5;s.add(ball(r*0.7,f.c,wx(f.x)+Math.cos(a)*r,0.13,wz(f.y)+Math.sin(a)*r))}
      s.add(ball(r*0.6,0xffc53d,wx(f.x),0.19,wz(f.y)))
    })
    const R=BOSS_R*S
    this.bee.add(oval(R,0xf7b923,0,0,0,0.76,0.61,1))
    for(const z of [-0.64,0.45]){
      const band=oval(R,0x493322,0,0,z,0.77,0.62,0.26);this.bee.add(band)
    }
    this.bee.add(ball(R*0.47,0xffd34c,0,0,-R*0.80))
    for(const d of [-1,1]){
      this.bee.add(ball(0.30,0xffffff,d*0.44,0.38,-R*1.04),ball(0.15,0x24233d,d*0.44,0.53,-R*1.09))
      const antenna=box(0.07,0.08,0.65,0x543322,d*0.48,0.12,-R*1.25);antenna.rotation.y=d*0.35;this.bee.add(antenna)
      const wing=oval(1.45,0xd0f3ff,d*1.42,0.55,0.18,1.05,0.09,0.62)
      const mat=wing.material as THREE.MeshStandardMaterial;mat.transparent=true;mat.opacity=0.80;mat.depthWrite=false
      this.wings.push(wing);this.bee.add(wing)
      for(let i=0;i<3;i++){const leg=box(0.65,0.12,0.12,0x543322,d*1.35,-0.42,(i-1)*0.62);leg.rotation.y=d*0.4;this.bee.add(leg)}
    }
    const sting=mesh(new THREE.ConeGeometry(0.31,0.85,8),0x543322,0,0,R*1.09);sting.rotation.x=Math.PI/2;this.bee.add(sting)
    s.add(this.bee)
    this.shadow=ring(R,0x54833f);s.add(this.shadow)
    ctx.players.forEach((p,i)=>{const ch=new three.PartyCharacter(p,i);ch.root.scale.setScalar(0.65);ch.setLabelVisible(false);s.add(ch.root);this.heroes.set(p.id,ch)})
  }
  update(dt:number,now:number,L:StingerStompLogic){
    const b=L.boss,alt=L.altitude(),tired=b.state==='rest'||b.state==='defeated'
    this.bee.position.set(wx(b.x),1.15+alt*2.8,wz(b.y)-alt*2.8)
    this.bee.rotation.y=-b.facing+Math.PI/2
    this.bee.rotation.z=tired?0.13:0
    this.wings.forEach((w,i)=>{w.rotation.z=(i===0?-1:1)*Math.sin(now*(tired?4:40))*(tired?0.13:0.65)})
    this.shadow.position.set(wx(b.x),0.10,wz(b.y));this.shadow.scale.setScalar(1-alt*0.15)
    this.heroes.forEach((ch,id)=>{const h=L.heroes.get(id)!;const lift=h.air>0?Math.sin((1-h.air/JUMP_TIME)*Math.PI)*70:0
      ch.root.position.set(wx(h.x),0.12+lift*S,wz(h.y-lift))
      if(Math.hypot(h.vx,h.vy)>5)ch.setFacing(Math.atan2(h.vx,h.vy))
      ch.root.visible=h.stun>0||h.invuln<=0||Math.floor(now*12)%2!==0
      ch.setAnimation(h.stun>0?'hit':h.air>0?'jump':Math.hypot(h.vx,h.vy)>20?'run':'idle');ch.update(dt)
    })
    while(this.needles.length<L.needles.length){const m=mesh(new THREE.ConeGeometry(NEEDLE_R*S*0.7,NEEDLE_R*S*4,8),0x67482a);this.engine.scene.add(m);this.needles.push(m)}
    this.needles.forEach((m,i)=>{const n=L.needles[i];m.visible=!!n;if(n){m.position.set(wx(n.x),0.3,wz(n.y));m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3(n.vx,0,n.vy).normalize())}})
    this.engine.renderer?.render(this.engine.scene,this.cam)
  }
  dispose(){this.engine.dispose()}
}
