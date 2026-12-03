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
import { FIRE_WARN,type DragonLogic,type Part } from './logic'
function limb(a:THREE.Vector3,b:THREE.Vector3,r:number,color:number){
  const m=mesh(new THREE.CapsuleGeometry(r,Math.max(0.05,a.distanceTo(b)-2*r),5,12),color)
  m.position.copy(a).add(b).multiplyScalar(0.5);m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),b.clone().sub(a).normalize());return m
}
interface HeroView{ch:three.PartyCharacter;shield:THREE.Mesh}
export class DragonScene{
  readonly engine:three.PartyThreeEngine
  private cam=camera()
  private dragon=new THREE.Group()
  private head=new THREE.Group()
  private wing=new THREE.Group()
  private tail=new THREE.Group()
  private parts:Record<Part,THREE.Group>
  private heroes=new Map<string,HeroView>()
  private fire:THREE.Mesh[]=[]
  constructor(ctx:GameContext){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0x7ec8ff,skyBottom:0xbbe2c2})
    this.engine.canvas.dataset.testid='dragon-raid-3d'
    const s=this.engine.scene
    for(let i=0;i<7;i++){const m=mesh(new THREE.ConeGeometry(3.2,4.2+(i%3)*0.8,5),i%2?0x79a987:0x5d906c,-9+i*3,py(960),-3);m.scale.z=0.6;s.add(m)}
    s.add(box(20,3.2,0.35,0x6aa364,0,py(925),-2.5))
    const purple=0x8659d5
    const body=sphere(2.08,purple,0,py(610),0);body.scale.set(1.18,0.84,0.74);this.dragon.add(body)
    const belly=sphere(1.16,0xffb35c,0.4,py(650),1.15);belly.scale.set(1.1,0.78,0.38);this.dragon.add(belly)
    for(const x of [-1.2,1.0]){
      this.dragon.add(box(0.68,0.84,0.74,0x563ba2,x,py(765),0.35))
      this.dragon.add(sphere(0.43,0x6c46bd,x+0.2,py(805),0.65))
    }
    this.head.position.set(px(1300),py(330),0.3)
    this.head.add(sphere(1.1,purple))
    const muzzle=sphere(0.65,0xa27be9,0.12,-0.40,0.88);muzzle.scale.set(1.35,0.63,0.62);this.head.add(muzzle)
    for(const d of [-1,1]){
      const horn=mesh(new THREE.ConeGeometry(0.23,0.92,8),0xffdf86,d*0.62,0.98,0);horn.rotation.z=-d*0.22;this.head.add(horn)
      this.head.add(sphere(0.27,0xffffff,d*0.44,0.18,0.88),sphere(0.12,0x25193d,d*0.44,0.14,1.10),sphere(0.073,0x4a3377,d*0.22,-0.41,1.26))
    }
    this.dragon.add(limb(new THREE.Vector3(1.2,py(565),0),new THREE.Vector3(3.05,py(365),0.3),0.56,purple),this.head)
    this.wing.position.set(px(900),py(400),-0.15)
    const shape=new THREE.Shape()
    shape.moveTo(0,-0.9);shape.lineTo(-2.2,2.35);shape.lineTo(-0.75,1.75);shape.lineTo(0.42,2.1);shape.lineTo(1.4,-0.75);shape.closePath()
    const membrane=mesh(new THREE.ExtrudeGeometry(shape,{depth:0.20,bevelEnabled:true,bevelThickness:0.065,bevelSize:0.06,bevelSegments:1,steps:1}),0xa180e6)
    this.wing.add(membrane)
    for(const a of [new THREE.Vector3(-2.2,2.35,0.26),new THREE.Vector3(-0.75,1.75,0.26),new THREE.Vector3(0.42,2.1,0.26)])this.wing.add(limb(new THREE.Vector3(0,-0.9,0.26),a,0.085,0x6543b0))
    this.dragon.add(this.wing)
    this.tail.position.set(px(790),py(640),0.2)
    const pts=[new THREE.Vector3(0,0,0),new THREE.Vector3(-1.0,-0.35,0.1),new THREE.Vector3(-2.0,-0.45,0.18),new THREE.Vector3(-3.0,0.12,0.22)]
    this.tail.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),24,0.30,10,false),purple))
    const tip=mesh(new THREE.ConeGeometry(0.50,0.85,4),0xff9f1c,-3.1,0.12,0.22);tip.rotation.z=Math.PI/2;this.tail.add(tip);this.dragon.add(this.tail)
    this.parts={head:this.head,wing:this.wing,tail:this.tail};s.add(this.dragon)
    ctx.players.forEach((p,i)=>{
      const slot=1840/ctx.players.length,x=40+slot*(i+0.5)
      const ch=new three.PartyCharacter(p,i);ch.setLabelVisible(false);ch.root.scale.setScalar(Math.min(0.55,slot/270));ch.root.position.set(px(x),py(1000),1.7);s.add(ch.root)
      const shield=mesh(new THREE.SphereGeometry(0.63,16,12),0x7bcaff)
      const mat=shield.material as THREE.MeshStandardMaterial;mat.transparent=true;mat.opacity=0.40;mat.depthWrite=false
      shield.position.set(px(x),py(945),2.1);s.add(shield);this.heroes.set(p.id,{ch,shield})
    })
    for(let i=0;i<45;i++){const f=sphere(0.18,i%3===0?0xffe8a3:i%3===1?0xffa000:0xff502e);s.add(f);this.fire.push(f)}
  }
  update(dt:number,now:number,logic:DragonLogic,over:boolean,hitFlash:number){
    const defeated=logic.defeatedAt!==null,glow=defeated?null:logic.glowAt(now)
    const warn=over?null:logic.warningAt(now),breath=over?null:logic.breathingAt(now)
    const dir=warn?.dir??breath?.dir??1,k=defeated?Math.min(1,(now-logic.defeatedAt!)/1.2):0
    this.dragon.position.set(now-hitFlash<0.12?Math.sin(now*120)*0.06:0,-k*1.2,0)
    this.dragon.rotation.z=-k*0.35
    this.head.position.x=px(1300+(dir-1)*50);this.head.rotation.y=(dir-1)*0.20
    this.wing.rotation.y=Math.sin(now*3)*0.20;this.tail.rotation.z=Math.sin(now*2)*0.12
    for(const part of Object.keys(this.parts) as Part[]){
      this.parts[part].traverse(o=>{if(o instanceof THREE.Mesh){const m=o.material as THREE.MeshStandardMaterial;m.emissive.set(glow===part?0xffca49:0x000000);m.emissiveIntensity=glow===part?0.45+0.25*Math.sin(now*8):0}})
    }
    this.heroes.forEach(({ch,shield},id)=>{
      const h=logic.heroes.get(id)!;shield.visible=!!warn&&logic.hasShield(id,warn)
      ch.setAnimation(defeated?'victory':logic.isStunned(id,now)&&!over?'hit':now-h.lastAt<0.2?'attack':'idle');ch.update(dt)
    })
    this.fire.forEach((m,i)=>{
      m.visible=!!breath;if(!breath)return
      const f=((now-breath.warnAt-FIRE_WARN)*2.4+i/45)%1
      const sx=px(1300+(breath.dir-1)*50),sy=py(390),tx=px([410,890,1510][breath.dir])
      m.position.set(sx+(tx-sx)*f+Math.sin(i*2.4)*f*2.5,sy+(py(1040)-sy)*f,2.0+Math.cos(i)*0.3)
      m.scale.setScalar(0.6+f*2.8)
    })
    this.engine.renderer?.render(this.engine.scene,this.cam)
  }
  dispose(){this.engine.dispose()}
}
