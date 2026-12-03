import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
function mesh(g:THREE.BufferGeometry,c:THREE.ColorRepresentation,x=0,y=0,z=0){
  const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:c,roughness:0.62,flatShading:true}))
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m
}
function box(w:number,h:number,d:number,c:THREE.ColorRepresentation,x=0,y=0,z=0){return mesh(new THREE.BoxGeometry(w,h,d),c,x,y,z)}
function ball(r:number,c:THREE.ColorRepresentation,x=0,y=0,z=0){return mesh(new THREE.SphereGeometry(r,16,10),c,x,y,z)}
function oval(r:number,c:THREE.ColorRepresentation,x:number,y:number,z:number,sx:number,sy:number,sz:number){const m=ball(r,c,x,y,z);m.scale.set(sx,sy,sz);return m}

const px=(x:number)=>(x-960)/100,py=(y:number)=>(540-y)/100
function camera(){const c=new THREE.OrthographicCamera(-9.6,9.6,5.4,-5.4,0.1,100);c.position.set(0,0,30);c.lookAt(0,0,0);return c}
import { PART_COUNT,type WrenchLogic } from './logic'
const POS=[[960,190],[700,400],[1220,400],[960,520],[850,840],[1070,840]]
export class RobotScene{
  readonly engine:three.PartyThreeEngine
  private cam=camera()
  private robot=new THREE.Group()
  private bolts:THREE.Mesh[]=[]
  private eyes:THREE.Mesh[]=[]
  private shield:THREE.Mesh
  private chars=new Map<string,three.PartyCharacter>()
  constructor(ctx:GameContext){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0xffe7a8,skyBottom:0xffb067})
    this.engine.canvas.dataset.testid='wrench-wreck-3d'
    const s=this.engine.scene
    s.add(box(20,2,2,0xbf8850,0,-4.9,-1.6))
    for(let x=-9;x<=9;x+=1.5)s.add(box(0.10,8,0.10,0xcda167,x,0,-2.3))
    for(const d of [-1,1]){
      this.robot.add(box(1.05,2.5,1.1,0x586d89,d*1.10,py(830)),box(1.15,3.3,1.0,0x667b99,d*3.45,py(550)))
      this.robot.add(ball(0.68,0x9babbe,d*2.6,py(400),0.18),box(1.35,0.5,1.4,0x384c67,d*1.10,py(960)))
    }
    this.robot.add(box(5.6,4,1.65,0x879dbb,0,py(530)),box(3.4,2,1.4,0xa6bad0,0,py(250)))
    this.robot.add(box(0.10,0.55,0.10,0x4a5a70,0,py(125)),ball(0.17,0xff4d4d,0,py(92)))
    for(const x of [-0.7,0.7]){const e=ball(0.30,0xffd23f,x,py(250),0.78);this.eyes.push(e);this.robot.add(e,ball(0.10,0x182b43,x,py(250),1.03))}
    for(let i=0;i<PART_COUNT;i++){
      const [x,y]=POS[i],hole=mesh(new THREE.CylinderGeometry(0.32,0.32,0.08,12),0x27384b,px(x),py(y),1.1);hole.rotation.x=Math.PI/2;this.robot.add(hole)
      const b=mesh(new THREE.CylinderGeometry(0.54,0.54,0.28,6),0xc9ced6,px(x),py(y),1.25);b.rotation.x=Math.PI/2;this.robot.add(b);this.bolts.push(b)
    }
    s.add(this.robot)
    this.shield=oval(1,0x4cc9f0,0,0,0,5.2,4.7,2.6)
    const m=this.shield.material as THREE.MeshStandardMaterial;m.transparent=true;m.opacity=0.17;m.depthWrite=false;s.add(this.shield)
    ctx.players.forEach((p,i)=>{const ch=new three.PartyCharacter(p,i);ch.setLabelVisible(false);ch.root.scale.setScalar(0.36);s.add(ch.root);this.chars.set(p.id,ch)})
  }
  update(dt:number,now:number,L:WrenchLogic,over:boolean,shake:number[]){
    const shield=!over&&L.shieldAt(now);this.shield.visible=shield
    this.robot.position.y=Math.sin(now*1.5)*0.06
    this.eyes.forEach(e=>{(e.material as THREE.MeshStandardMaterial).color.set(shield?0x4cc9f0:0xffd23f)})
    this.bolts.forEach((v,i)=>{const b=L.bolts[i],[x,y]=POS[i],f=b.fellAt===null?0:Math.max(0,Math.min(1,(now-b.fellAt)/0.8))
      v.visible=f<1;v.position.set(px(x)+(now-shake[i]<0.12?Math.sin(now*140)*0.08:0),py(y)-f*3,1.25+f)
      v.rotation.z=f*5;v.scale.setScalar(1-f*0.5)
      const m=v.material as THREE.MeshStandardMaterial;m.emissive.set([...L.mechs.values()].some(p=>p.part===i)?0xffd23f:0);m.emissiveIntensity=0.36
    })
    const count=new Map<number,number>()
    this.chars.forEach((ch,id)=>{const m=L.mechs.get(id)!;ch.root.visible=m.part>=0;if(m.part<0)return
      const [x,y]=POS[m.part],i=count.get(m.part)??0;count.set(m.part,i+1)
      ch.root.position.set(px(x-100+i*47),py(y-25),2.0);ch.setAnimation(L.isStunned(id,now)?'hit':now-m.lastAt<0.20?'swing':'idle');ch.update(dt)
    })
    this.engine.renderer?.render(this.engine.scene,this.cam)
  }
  dispose(){this.engine.dispose()}
}
