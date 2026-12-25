import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
function mesh(g:THREE.BufferGeometry,c:THREE.ColorRepresentation,x=0,y=0,z=0){
  const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:c,roughness:0.62,flatShading:true}))
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m
}
function box(w:number,h:number,d:number,c:THREE.ColorRepresentation,x=0,y=0,z=0){return mesh(new THREE.BoxGeometry(w,h,d),c,x,y,z)}
function ball(r:number,c:THREE.ColorRepresentation,x=0,y=0,z=0){return mesh(new THREE.SphereGeometry(r,16,10),c,x,y,z)}

const px=(x:number)=>(x-960)/100,py=(y:number)=>(540-y)/100
function camera(){const c=new THREE.OrthographicCamera(-9.6,9.6,5.4,-5.4,0.1,100);c.position.set(0,0,30);c.lookAt(0,0,0);return c}
import type { JuiceLogic } from './logic'
const X=[420,960,1500]
interface Worker{ch:three.PartyCharacter;id:string;station:number}
export class JuiceScene{
  readonly engine:three.PartyThreeEngine
  private cam=camera()
  private stations:THREE.Mesh[]=[]
  private rollers:THREE.Mesh[]=[]
  private bottle=new THREE.Group()
  private liquid:THREE.Mesh
  private fruit:THREE.Mesh
  private workers:Worker[]=[]
  constructor(ctx:GameContext){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0xfff4c2,skyBottom:0xffc46b})
    this.engine.useFlatBackdrop({theme:'indoor',eye:[0,7,22],look:[0,6,0],radius:15,ground:0xe8b98a})
    this.engine.canvas.dataset.testid='juice-works-3d'
    const s=this.engine.scene;s.add(box(20,4,1.2,0xe9b776,0,-3.8,-1.8))
    s.add(box(16.2,0.5,0.85,0x4a5058,0,py(665),0))
    for(let i=0;i<27;i++){const m=box(0.3,0.12,0.65,0x87929b,-8+i*0.60,py(655),0.46);s.add(m);this.rollers.push(m)}
    for(const x of X){
      const m=box(4.2,2.5,0.65,0xfff5dc,px(x),py(505),-0.5);s.add(m);this.stations.push(m)
      s.add(box(3.6,0.18,0.7,0x9b744d,px(x),py(580),0.02))
      s.add(box(0.14,1.5,0.4,0xa18c72,px(x)-1.7,py(505),0.03),box(0.14,1.5,0.4,0xa18c72,px(x)+1.7,py(505),0.03))
    }
    // 榨汁機、裝瓶機、出貨貨箱
    s.add(box(0.78,0.86,0.58,0xec9e41,px(420)-1.12,py(502),0.2),ball(0.32,0xf3b14c,px(420)-1.12,py(457),0.3))
    s.add(box(0.78,0.66,0.62,0x8ba9bf,px(960)+1.1,py(481),0.22),box(0.15,0.57,0.15,0x4b687b,px(960)+1.1,py(535),0.35))
    for(const d of [-1,1])s.add(box(0.88,0.65,0.58,0xb17c40,px(1500)+d*1.1,py(540),0.26))
    this.liquid=mesh(new THREE.CylinderGeometry(0.35,0.35,0.72,16),0xff9f1c,0,0.36)
    const glass=mesh(new THREE.CylinderGeometry(0.39,0.39,0.8,16),0xf4fbff,0,0.40)
    const gm=glass.material as THREE.MeshStandardMaterial;gm.transparent=true;gm.opacity=0.26;gm.depthWrite=false
    this.bottle.add(this.liquid,glass,mesh(new THREE.CylinderGeometry(0.19,0.28,0.23,12),0xe5edf1,0,0.91),mesh(new THREE.CylinderGeometry(0.21,0.21,0.10,12),0x3978bc,0,1.07));s.add(this.bottle)
    this.fruit=ball(0.30,0xff9f1c);s.add(this.fruit)
    for(let station=0;station<3;station++)ctx.players.forEach((p,i)=>{const ch=new three.PartyCharacter(p,i);ch.setFacing(0);ch.setLabelVisible(false);s.add(ch.root);this.workers.push({ch,id:p.id,station})})
  }
  update(dt:number,now:number,L:JuiceLogic,press:Map<string,number>){
    const cur=L.current(now)
    this.stations.forEach((m,i)=>{const mat=m.material as THREE.MeshStandardMaterial;mat.color.set(cur?.step===i?0xffe58b:0xfff5dc);mat.emissive.set(cur?.step===i?0x775010:0);mat.emissiveIntensity=0.25})
    this.rollers.forEach((m,i)=>{m.position.x=-8+((i*0.6+now*1.2)%16.2)})
    this.bottle.visible=!!cur;this.fruit.visible=!!cur&&cur.step===0
    if(cur){const x=X[Math.min(2,cur.step)],big=cur.step>=2&&cur.need[1]==='big'
      this.bottle.position.set(px(x),py(560)+0.05*Math.sin(now*6),0.65);this.bottle.scale.setScalar(big?1.1:0.82)
      this.liquid.visible=cur.step>=1;(this.liquid.material as THREE.MeshStandardMaterial).color.set(cur.need[0]==='orange'?0xff9f1c:0xe63946)
      this.fruit.position.set(px(x),py(500),1.0);(this.fruit.material as THREE.MeshStandardMaterial).color.set(cur.need[0]==='orange'?0xff9f1c:0xe63946)
    }
    for(let station=0;station<3;station++){
      const list=this.workers.filter(w=>w.station===station&&L.stationsOf(w.id).includes(station as 0|1|2))
      this.workers.filter(w=>w.station===station).forEach(w=>{w.ch.root.visible=list.includes(w)})
      const width=440/Math.max(1,list.length)
      list.forEach((w,k)=>{const ch=w.ch;ch.root.scale.setScalar(Math.min(0.63,width/145));ch.root.position.set(px(X[station]-220+(k+0.5)*width),py(850),0.8);ch.setAnimation(now-(press.get(w.id)??-9)<0.25?'swing':'idle');ch.update(dt)})
    }
    this.engine.renderFlat(this.cam)
  }
  dispose(){this.engine.dispose()}
}
