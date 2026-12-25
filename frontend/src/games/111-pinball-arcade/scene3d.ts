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
import { tableCells } from './layout'
import { TW,TH,WALLS,FLIP_LEN,FLIP_THICK,BALL_R,BUMPER_DEF,TARGET_DEF,type PinballLogic } from './logic'
interface TableView{operator:three.PartyCharacter;root:THREE.Group;bed:THREE.Mesh;ball:THREE.Mesh;bumpers:THREE.Mesh[];targets:THREE.Mesh[];flippers:THREE.Group[]}
const colors=[0xff5ca8,0x4cc9f0,0xffc12e]
export class PinballScene{
  readonly engine:three.PartyThreeEngine
  private cam=camera()
  private tables=new Map<string,TableView>()
  private lastNow=0
  constructor(ctx:GameContext){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0x1d1b4f,skyBottom:0x0c0a2a})
    this.engine.useFlatBackdrop({theme:'indoor',eye:[0,5,22],look:[0,5.5,0],radius:14,ground:0x8d6fb8})
    this.engine.canvas.dataset.testid='pinball-arcade-3d'
    const s=this.engine.scene,cells=tableCells(ctx.players.length),roomy=ctx.players.length<=4
    ctx.players.forEach((p,i)=>{
      const c=cells[i],scale=Math.min((c.w-20)/TW,(c.h-46-14)/TH),w=TW*scale,ox=c.cx-w/2,oy=c.y+50
      const root=new THREE.Group();root.position.set(px(ox),py(oy),0);root.scale.setScalar(scale/100)
      const shape=new THREE.Shape();shape.moveTo(0,-110);shape.lineTo(110,0);shape.lineTo(390,0);shape.lineTo(500,-110);shape.lineTo(500,-TH);shape.lineTo(0,-TH);shape.closePath()
      const bed=mesh(new THREE.ExtrudeGeometry(shape,{depth:12,bevelEnabled:false}),0x2e2a8a);root.add(bed)
      // 木製機台外框與檯面圖案：都在檯面後方或貼在檯面上，不影響彈珠判讀
      const frame=new THREE.Shape();frame.moveTo(-26,-98);frame.lineTo(98,26);frame.lineTo(402,26);frame.lineTo(526,-98);frame.lineTo(526,-TH-34);frame.lineTo(-26,-TH-34);frame.closePath()
      root.add(mesh(new THREE.ExtrudeGeometry(frame,{depth:10,bevelEnabled:false}),0x7a4a2c,0,0,-14))
      const art=(g:THREE.BufferGeometry,color:number,x:number,y:number,z=12.6)=>{const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color}));m.position.set(x,-y,z);root.add(m);return m}
      art(new THREE.CircleGeometry(205,48),0x3a349f,250,300);art(new THREE.RingGeometry(196,205,48),0x6f66dd,250,300,12.8)
      for(let k=0;k<10;k++){const ray=art(new THREE.PlaneGeometry(26,150),0x4a43b8,250,300,12.9);ray.rotation.z=k*Math.PI/5;ray.translateY(112)}
      art(new THREE.CircleGeometry(46,32),0x6f66dd,250,300,13)
      for(let k=0;k<3;k++)for(const d of [-1,1]){const arrow=art(new THREE.PlaneGeometry(92,12),0x6f66dd,250+d*36,662+k*34,12.8);arrow.rotation.z=d*.62}
      const lamps=[[0,-110],[55,-55],[110,0],[180,0],[250,0],[320,0],[390,0],[445,-55],[500,-110]];for(const [lx,ly] of lamps){const m=ball(9,0xffe9a8,lx+(lx<250?-13:lx>250?13:0),ly+13,4);const mat=m.material as THREE.MeshStandardMaterial;mat.emissive.set(0xffb52e);mat.emissiveIntensity=.9;root.add(m)}
      const rail=(ax:number,ay:number,bx:number,by:number,color:THREE.ColorRepresentation)=>{const m=box(Math.hypot(bx-ax,by-ay),8,13,color,(ax+bx)/2,-(ay+by)/2,16);m.rotation.z=-Math.atan2(by-ay,bx-ax);root.add(m)}
      rail(0,110,0,TH,p.hex);rail(TW,110,TW,TH,p.hex);rail(110,0,390,0,p.hex)
      WALLS.forEach(w=>rail(w.ax,w.ay,w.bx,w.by,0xc9c6ff))
      const bumpers=BUMPER_DEF.map((b,i)=>{const m=mesh(new THREE.CylinderGeometry(b.r,b.r,15,24),colors[i],b.x,-b.y,22);m.rotation.x=Math.PI/2;root.add(m);return m})
      const targets=TARGET_DEF.map(t=>{const m=mesh(new THREE.CylinderGeometry(t.r,t.r,9,16),0x4a4780,t.x,-t.y,20);m.rotation.x=Math.PI/2;root.add(m);return m})
      const flippers=[0,1].map(()=>{const g=new THREE.Group();g.add(box(FLIP_LEN,FLIP_THICK*2,12,p.hex,FLIP_LEN/2,0,0),ball(7,0xffffff));root.add(g);return g})
      const marble=ball(BALL_R,0xdbe4f2,0,0,30);root.add(marble);s.add(root)
      // The existing 40px portrait slot becomes a live 3D operator, outside the physics table.
      const operator=new three.PartyCharacter(p,i);operator.setLabelVisible(false);operator.setFacing(0)
      operator.root.scale.setScalar(roomy?0.4:0.17)
      const nameX=c.cx-Math.max(w/2,150)
      operator.root.position.set(px(nameX+(roomy?30:20)),py(c.y+(roomy?52:44)),1.4);s.add(operator.root)
      this.tables.set(p.id,{operator,root,bed,ball:marble,bumpers,targets,flippers})
    })
  }
  update(now:number,L:PinballLogic,flash:Map<string,number[]>,bonus:Map<string,number>){
    const dt=Math.max(0,Math.min(0.1,now-this.lastNow));this.lastNow=now
    this.tables.forEach((v,id)=>{const t=L.tables.get(id)!;
      v.operator.setAnimation(t.out?'lose':now-(bonus.get(id)??-9)<0.6?'victory':Math.max(t.flippers.L.upUntil,t.flippers.R.upUntil)>t.time?'swing':'idle');v.operator.update(dt);
      v.ball.visible=!!t.ball;if(t.ball)v.ball.position.set(t.ball.x,-t.ball.y,30)
      ;(v.bed.material as THREE.MeshStandardMaterial).color.set(now-(bonus.get(id)??-9)<0.6?0x7852d6:0x2e2a8a)
      v.bumpers.forEach((m,i)=>{const hit=now-(flash.get(id)?.[i]??-9)<0.15;m.scale.setScalar(hit?1.12:1);(m.material as THREE.MeshStandardMaterial).color.set(hit?0xffffff:colors[i])})
      v.targets.forEach((m,i)=>{const mat=m.material as THREE.MeshStandardMaterial;mat.color.set(t.targets[i].lit?0xffe066:0x4a4780);mat.emissive.set(t.targets[i].lit?0xffb923:0x000000);mat.emissiveIntensity=0.6})
      ;[t.flippers.L,t.flippers.R].forEach((f,i)=>{v.flippers[i].position.set(f.px,-f.py,24);v.flippers[i].rotation.z=-f.angle})
    })
    this.engine.captureCharacterAudit()
    this.engine.renderFlat(this.cam)
  }
  dispose(){this.tables.forEach(v=>v.operator.disposeModel());this.engine.dispose()}
}
