import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'

function mesh(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, x=0,y=0,z=0) {
  const m=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:0.58,flatShading:true}))
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true
  return m
}
function box(w:number,h:number,d:number,color:THREE.ColorRepresentation,x=0,y=0,z=0){
  return mesh(new THREE.BoxGeometry(w,h,d),color,x,y,z)
}

const px=(x:number)=>(x-960)/100
const py=(y:number)=>(540-y)/100
function camera(){
  const c=new THREE.OrthographicCamera(-9.6,9.6,5.4,-5.4,0.1,80)
  c.position.set(0,0,30);c.lookAt(0,0,0);return c
}
import type { ProducePickLogic } from './logic'
type Fx={at:number;teamId:string;kind:number;rot:boolean}
interface Plot {plants:THREE.Group[][];members:three.PartyCharacter[];basket:THREE.Group[][];truck:THREE.Group}
function vegetable(kind:number){
  const root=new THREE.Group()
  if(kind===0){
    const carrot=mesh(new THREE.ConeGeometry(0.16,0.44,8),0xf98a24,0,-0.04,0)
    carrot.rotation.z=Math.PI;root.add(carrot)
    for(let i=-1;i<=1;i++){const leaf=mesh(new THREE.ConeGeometry(0.065,0.23,5),0x49b85a,i*0.075,0.25,0);leaf.rotation.z=-i*0.5;root.add(leaf)}
  }else if(kind===1){
    const tomato=mesh(new THREE.SphereGeometry(0.23,12,8),0xe9423a)
    tomato.scale.y=0.85;root.add(tomato)
    const leaf=mesh(new THREE.ConeGeometry(0.16,0.08,5),0x329744,0,0.19,0);root.add(leaf)
  }else{
    root.add(mesh(new THREE.SphereGeometry(0.23,10,8),0x83c95a))
    for(let i=0;i<5;i++){const a=i*Math.PI*2/5;const leaf=mesh(new THREE.DodecahedronGeometry(0.16,0),i%2?0x3d9e50:0xa3db74,Math.cos(a)*0.13,Math.sin(a)*0.13,0.06);leaf.scale.set(0.85,1.2,0.65);root.add(leaf)}
  }
  return root
}
/** 兩隊菜園、蔬果、木箱與出貨車；只呈現既有訂單及採收狀態。 */
export class ProduceScene {
  readonly engine:three.PartyThreeEngine
  private cam=camera()
  private plots=new Map<string,Plot>()
  private effects:{root:THREE.Group;models:THREE.Group[]}[]=[]
  constructor(ctx:GameContext,logic:ProducePickLogic){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0x9be7ff,skyBottom:0xbdf5a0})
    this.engine.canvas.dataset.testid='produce-pick-3d'
    const scene=this.engine.scene
    scene.add(box(20,11,0.5,0x9bd681,0,0,-2))
    logic.gardens.forEach((gd,i)=>{
      const x=40+i*940
      scene.add(box(8.9,9.5,0.45,0x74b85c,px(x+450),py(580),-0.7))
      scene.add(box(8.2,2.2,0.55,0x8e582f,px(x+450),py(310),-0.12))
      scene.add(box(7.88,1.88,0.17,0xfff6dd,px(x+450),py(310),0.25))
      scene.add(box(8.2,3.6,0.46,0x946039,px(x+450),py(630),-0.15))
      const plants:THREE.Group[][]=[]
      for(let k=0;k<3;k++){
        const y=510+k*115
        scene.add(box(7.8,0.8,0.18,0x684126,px(x+450),py(y),0.16))
        const row:THREE.Group[]=[]
        for(let j=0;j<8;j++){
          const v=vegetable(k)
          v.position.set(px(x+110+j*680/7),py(y),0.65);v.scale.setScalar(1.25);scene.add(v);row.push(v)
        }
        plants.push(row)
      }
      const basket:THREE.Group[][]=[]
      for(let k=0;k<3;k++){
        const row:THREE.Group[]=[]
        for(let j=0;j<3;j++){
          const v=vegetable(k);v.scale.setScalar(1.05);scene.add(v);row.push(v)
        }
        basket.push(row)
      }
      const truck=new THREE.Group()
      truck.add(box(0.85,0.48,0.43,0xf6c979,-0.18,0,0),box(0.38,0.43,0.45,gd.team.color,0.42,-0.02,0),box(0.23,0.20,0.035,0xb8e5f7,0.45,0.07,0.24))
      for(const xx of [-0.35,0.38]){const wheel=mesh(new THREE.CylinderGeometry(0.13,0.13,0.10,12),0x25282c,xx,-0.28,0.25);wheel.rotation.x=Math.PI/2;truck.add(wheel)}
      scene.add(truck)
      const members:three.PartyCharacter[]=[]
      const cols=Math.min(4,gd.team.members.length),cw=(900-60)/cols
      gd.team.members.forEach((id,k)=>{
        const p=ctx.player(id);if(!p)return
        const ch=new three.PartyCharacter(p,ctx.players.indexOf(p));ch.setFacing(0)
        ch.root.scale.setScalar(0.40);ch.root.position.set(px(x+30+cw*(k%cols)+cw/2-60),py(960+Math.floor(k/cols)*80),0.75)
        ch.setLabelVisible(false);scene.add(ch.root);members.push(ch)
      })
      this.plots.set(gd.team.id,{plants,members,basket,truck})
    })
    for(let i=0;i<60;i++){
      const root=new THREE.Group()
      const models=[0,1,2].map(vegetable);root.add(...models);root.visible=false;scene.add(root)
      this.effects.push({root,models})
    }
  }
  update(dt:number,now:number,logic:ProducePickLogic,fx:Fx[]){
    logic.gardens.forEach((gd,i)=>{
      const v=this.plots.get(gd.team.id)!,x=40+i*940
      v.plants.forEach((row,k)=>row.forEach((p,j)=>{p.rotation.z=Math.sin(now*3+j+k)*0.10}))
      const need=logic.need(gd),kinds=[0,1,2].filter(k=>need[k]>0),slotW=740/kinds.length
      v.basket.forEach((row,k)=>row.forEach((p,j)=>{
        p.visible=j<gd.basket[k]
        const sx=x+80+slotW*kinds.indexOf(k)+slotW/2
        p.position.set(px(sx+(j-(need[k]-1)/2)*62),py(322),0.75)
      }))
      const shipping=now-gd.lastShipAt<0.8
      v.truck.visible=shipping;v.truck.position.set(px(x+200+Math.max(0,now-gd.lastShipAt)*650),py(450),0.85)
      v.members.forEach(ch=>{
        const active=fx.some(f=>f.teamId===gd.team.id&&now-f.at<0.3&&(logic.roles.get(ch.player.id)??[]).includes(f.kind))
        ch.setAnimation(shipping?'victory':active?'swing':'idle');ch.update(dt)
      })
    })
    const active=fx.filter(f=>now-f.at<0.7)
    const offsets=new Map<string,number>()
    this.effects.forEach((v,i)=>{
      const f=active[i];v.root.visible=!!f;if(!f)return
      const n=offsets.get(f.teamId)??0;offsets.set(f.teamId,n+1)
      const gi=logic.gardens.findIndex(g=>g.team.id===f.teamId)
      const t=Math.max(0,(now-f.at)/0.7),x=40+gi*940+200+(n*137)%500
      v.root.position.set(px(x),py(510+f.kind*115-t*300),1.0)
      v.root.scale.setScalar((1-t)*1.5);v.root.rotation.z=t*3
      v.models.forEach((m,k)=>{m.visible=k===f.kind&&!f.rot})
    })
    this.engine.renderer?.render(this.engine.scene,this.cam)
  }
  dispose(){this.engine.dispose()}
}
