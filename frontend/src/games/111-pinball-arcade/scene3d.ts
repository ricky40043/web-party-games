import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
function mesh(g:THREE.BufferGeometry,c:THREE.ColorRepresentation,x=0,y=0,z=0){
  const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:c,roughness:0.58,flatShading:true}))
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m
}
function box(w:number,h:number,d:number,c:THREE.ColorRepresentation,x=0,y=0,z=0){return mesh(new THREE.BoxGeometry(w,h,d),c,x,y,z)}
function ball(r:number,c:THREE.ColorRepresentation,x=0,y=0,z=0){return mesh(new THREE.SphereGeometry(r,16,10),c,x,y,z)}

const px=(x:number)=>(x-960)/100,py=(y:number)=>(540-y)/100
function camera(){const c=new THREE.OrthographicCamera(-9.6,9.6,5.4,-5.4,0.1,100);c.position.set(0,0,30);c.lookAt(0,0,0);return c}
import { draw } from '@/sdk'
import { TW,TH,WALLS,FLIP_LEN,FLIP_THICK,BALL_R,BUMPER_DEF,TARGET_DEF,type PinballLogic } from './logic'
interface TableView{root:THREE.Group;bed:THREE.Mesh;ball:THREE.Mesh;bumpers:THREE.Mesh[];targets:THREE.Mesh[];flippers:THREE.Group[]}
const colors=[0xff5ca8,0x4cc9f0,0xffc12e]
export class PinballScene{
  readonly engine:three.PartyThreeEngine
  private cam=camera()
  private tables=new Map<string,TableView>()
  constructor(ctx:GameContext){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0x1d1b4f,skyBottom:0x0c0a2a})
    this.engine.canvas.dataset.testid='pinball-arcade-3d'
    const s=this.engine.scene,cells=draw.grid(ctx.players.length,90,1070,20,1900)
    ctx.players.forEach((p,i)=>{
      const c=cells[i],scale=Math.min((c.w-20)/TW,(c.h-46-14)/TH),w=TW*scale,ox=c.cx-w/2,oy=c.y+50
      const root=new THREE.Group();root.position.set(px(ox),py(oy),0);root.scale.setScalar(scale/100)
      const shape=new THREE.Shape();shape.moveTo(0,-110);shape.lineTo(110,0);shape.lineTo(390,0);shape.lineTo(500,-110);shape.lineTo(500,-TH);shape.lineTo(0,-TH);shape.closePath()
      const bed=mesh(new THREE.ExtrudeGeometry(shape,{depth:12,bevelEnabled:false}),0x2e2a8a);root.add(bed)
      const rail=(ax:number,ay:number,bx:number,by:number,color:THREE.ColorRepresentation)=>{const m=box(Math.hypot(bx-ax,by-ay),8,13,color,(ax+bx)/2,-(ay+by)/2,16);m.rotation.z=-Math.atan2(by-ay,bx-ax);root.add(m)}
      rail(0,110,0,TH,p.hex);rail(TW,110,TW,TH,p.hex);rail(110,0,390,0,p.hex)
      WALLS.forEach(w=>rail(w.ax,w.ay,w.bx,w.by,0xc9c6ff))
      const bumpers=BUMPER_DEF.map((b,i)=>{const m=mesh(new THREE.CylinderGeometry(b.r,b.r,15,24),colors[i],b.x,-b.y,22);m.rotation.x=Math.PI/2;root.add(m);return m})
      const targets=TARGET_DEF.map(t=>{const m=mesh(new THREE.CylinderGeometry(t.r,t.r,9,16),0x4a4780,t.x,-t.y,20);m.rotation.x=Math.PI/2;root.add(m);return m})
      const flippers=[0,1].map(()=>{const g=new THREE.Group();g.add(box(FLIP_LEN,FLIP_THICK*2,12,p.hex,FLIP_LEN/2,0,0),ball(7,0xffffff));root.add(g);return g})
      const marble=ball(BALL_R,0xdbe4f2,0,0,30);root.add(marble);s.add(root)
      this.tables.set(p.id,{root,bed,ball:marble,bumpers,targets,flippers})
    })
  }
  update(now:number,L:PinballLogic,flash:Map<string,number[]>,bonus:Map<string,number>){
    this.tables.forEach((v,id)=>{const t=L.tables.get(id)!;v.ball.visible=!!t.ball;if(t.ball)v.ball.position.set(t.ball.x,-t.ball.y,30)
      ;(v.bed.material as THREE.MeshStandardMaterial).color.set(now-(bonus.get(id)??-9)<0.6?0x7852d6:0x2e2a8a)
      v.bumpers.forEach((m,i)=>{const hit=now-(flash.get(id)?.[i]??-9)<0.15;m.scale.setScalar(hit?1.12:1);(m.material as THREE.MeshStandardMaterial).color.set(hit?0xffffff:colors[i])})
      v.targets.forEach((m,i)=>{const mat=m.material as THREE.MeshStandardMaterial;mat.color.set(t.targets[i].lit?0xffe066:0x4a4780);mat.emissive.set(t.targets[i].lit?0xffb923:0x000000);mat.emissiveIntensity=0.6})
      ;[t.flippers.L,t.flippers.R].forEach((f,i)=>{v.flippers[i].position.set(f.px,-f.py,24);v.flippers[i].rotation.z=-f.angle})
    })
    this.engine.renderer?.render(this.engine.scene,this.cam)
  }
  dispose(){this.engine.dispose()}
}
