import * as THREE from 'three'
import { defineGame, draw, three, type GameContext, type PlayerInput } from '@/sdk'
import { ExpansionRound, box, cylinder, ball, mesh, mat, power } from '@/sdk/expansion-round'
import { DiscLogic, trajectory, FLIGHT, DURATION, playerX, segmentY, type Impact } from './logic'

const SAND=0xe8bd79
function cactusBall(head:boolean){
 const g=new THREE.Group()
 const shell=mesh(g,new THREE.SphereGeometry(.46,18,12),mat(head?0xf7b954:0xe9a446))
 shell.scale.set(1,.83,1)
 for(let i=0;i<8;i++){
  const a=i*Math.PI/4
  const spike=mesh(g,new THREE.ConeGeometry(.105,.29,5),mat(0x795b43),Math.cos(a)*.45,0,Math.sin(a)*.45)
  spike.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3(Math.cos(a),.2,Math.sin(a)).normalize())
 }
 if(head){
  for(const x of [-.17,.17]){
   const eye=ball(g,.125,0x442d32,x,.095,.39);eye.scale.set(.85,1.24,.48)
   ball(g,.045,0xfff2cc,x-.025,.14,.446)
  }
  const smile=mesh(g,new THREE.TorusGeometry(.14,.033,6,16,Math.PI),mat(0x6b3940),0,-.06,.405)
  smile.rotation.z=Math.PI
  for(let i=0;i<3;i++){const spike=mesh(g,new THREE.ConeGeometry(.1,.24,5),mat(0x795b43),(i-1)*.22,.43,0);spike.rotation.z=(1-i)*.25}
 }else for(let i=0;i<5;i++){
  const a=i*2.399;const spot=ball(g,.055,0xc58240,Math.cos(a)*.43,.15*Math.sin(i),Math.sin(a)*.43);spot.scale.set(1,.75,1)
 }
 return g
}
function boomerang(color:string){
 const g=new THREE.Group(),shape=new THREE.Shape()
 shape.moveTo(-.83,.37);shape.quadraticCurveTo(-.95,.15,-.66,.02);shape.lineTo(-.15,-.33);shape.quadraticCurveTo(0,-.43,.18,-.32);shape.lineTo(.78,.05);shape.quadraticCurveTo(.98,.22,.79,.38);shape.quadraticCurveTo(.66,.49,.48,.38);shape.lineTo(0,.12);shape.lineTo(-.49,.4);shape.quadraticCurveTo(-.68,.52,-.83,.37)
 const geo=new THREE.ExtrudeGeometry(shape,{depth:.12,bevelEnabled:true,bevelSize:.04,bevelThickness:.035,bevelSegments:2,steps:1})
 const blade=mesh(g,geo,mat(color));blade.rotation.x=-Math.PI/2
 for(const x of [-.66,.66]){const cap=box(g,.22,.15,.21,0xffe3a5,x,.06,-.29);cap.rotation.y=x<0?.45:-.45}
 return g
}
type Debris={group:THREE.Group;at:number;origin:THREE.Vector3;velocity:THREE.Vector3;spin:number}
type Pop={at:number;points:number;pos:THREE.Vector3}
class Game extends ExpansionRound{
 private logic!:DiscLogic
 private towers:THREE.Group[]=[]
 private discs=new Map<string,THREE.Group>()
 private trails=new Map<string,THREE.Mesh[]>()
 private last=new Map<string,number>()
 private debris:Debris[]=[]
 private pops:Pop[]=[]
 private flash=new Map<number,number>()
 private projected=new THREE.Vector3()
  constructor(ctx:GameContext){super(ctx,'迴旋飛鏢團',`向前揮出｜刺球身體 +1｜頭部 +${ctx.options?.headPoints ?? 3}`)}
 protected setup(){
  this.logic=new DiscLogic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.options?.headPoints)
  // A connected arena rather than an isolated floating rectangular platform.
  const ground=mesh(this.field,new THREE.PlaneGeometry(34,30),mat(SAND),0,-.13,-2);ground.rotation.x=-Math.PI/2;ground.userData.cameraDecor=true
  const stage=box(this.field,22,.4,2.35,0xb97c46,0,.02,6.4)
  stage.receiveShadow=true
  for(let i=0;i<22;i++){box(this.field,.94,.08,2.24,i%3===0?0xd69a59:0xe4ad69,i-10.5,.26,6.4);box(this.field,.08,.08,2.25,0xa86839,i-11,.26,6.4)}
  // Soft sand ridges and stones around the actual playfield.
  for(let i=0;i<22;i++){
   const x=(i%2?1:-1)*(11.9+(i%3)*.6),z=-10.9+Math.floor(i/2)*1.55
   const rock=mesh(this.field,new THREE.DodecahedronGeometry(.42+(i%3)*.12,0),mat(i%2?0xd8b88d:0xe7c9a0),x,.12,z);rock.scale.set(1.45,.65,1);rock.rotation.y=i*1.8
  }
  for(let i=0;i<18;i++){const x=-10.8+i*1.24;const rock=mesh(this.field,new THREE.DodecahedronGeometry(.38+(i%3)*.11,0),mat(0xc9aa86),x,.17,-11.2);rock.scale.set(1.5,.7,1)}
  for(let i=0;i<20;i++){const x=(i*7.31%20)-10,z=-10+(i*3.71%14);const mark=mesh(this.field,new THREE.SphereGeometry(.055+(i%3)*.03,7,5),mat(0xd2a467),x,-.1,z);mark.scale.set(2,.28,1)}
  // Real world-space dunes frame the arena even when the opaque sand plane
  // hides the independent backdrop. No gameplay collider is attached.
  for(const [x,z,w,h,d,color] of [[-12,-15,10,3.8,7,0xdbaa6d],[0,-17,16,4.6,8,0xe5b878],[12,-16,12,4.1,8,0xd9a567],[-16,-7,6,2.2,9,0xe4b97c],[16,-5,6,2.8,8,0xdcb277]]){
   const dune=mesh(this.field,new THREE.SphereGeometry(.5,20,12),mat(color),x,-.2,z);dune.scale.set(w,h,d);dune.userData.cameraDecor=true
  }
  for(const [x,z,h] of [[-12,-9,2.9],[12,-8,3.3],[-13,-2,2.2],[11.9,1,2.4]]){
   const green=0x668c58
   cylinder(this.field,.23,h,green,x,h/2,z)
   for(const side of [-1,1]){
    const y=h*(side<0?.47:.61)
    box(this.field,.62,.27,.27,green,x+side*.29,y,z)
    cylinder(this.field,.13,h*.32,green,x+side*.58,y+h*.16,z)
   }
  }
  const n=this.ctx.players.length
  this.camPos.set(0,n>4?13:10.8,n>4?24:20.8);this.camLook.set(0,1,-2.3)
  this.groupCamera=new three.GroupCameraController({
   preset:'top-down-arena',
   direction:[0,0.48,0.88],
   lookAtOffset:[0,0.9,-1.2],
   minDistance:13.5,
   maxDistance:25.5,
   bounds:{minX:-4,maxX:4,minZ:-4,maxZ:4},
  })
  if(this.artStyle==='detailed'&&this.assets){
   this.engine.canvas.dataset.detailedScene='loading'
   void Promise.all([
    this.assets.loadPbrMaterial('material.planks.01',{repeat:[6,1],roughness:0.8}).then(m=>{if(!this.destroyed)stage.material=m}),
    this.assets.loadPbrMaterial('material.bricks.01',{repeat:[8,8],color:0xf3d49f,roughness:0.92}).then(m=>{if(!this.destroyed)ground.material=m}),
    // 沙地只到 ±17，外側要一路落到遠景地面（約 -3.1）；頂端高度與寬度不變
    this.assets.placeModel('nature.rock.volcanic_face.01',[
     {x:-18,y:-3.3,z:-15,height:11.8,scaleX:.76,scaleZ:.76,rotationY:0.55},
     {x:18,y:-3.3,z:-15,height:11.8,scaleX:.76,scaleZ:.76,rotationY:-0.55},
    ]),
    this.assets.placeModel('nature.tree.oak.01',[
     {x:-15,y:0,z:-4,height:6.5,rotationY:0.4},
     {x:15,y:0,z:-5,height:6.8,rotationY:-0.7},
    ]),
    this.assets.applyHdri(this.engine.scene,'hdri.day.01',{asBackground:false}),
   ]).then(()=>{if(!this.destroyed)this.engine.canvas.dataset.detailedScene='loaded'})
     .catch(()=>{if(!this.destroyed)this.engine.canvas.dataset.detailedScene='partial'})
  }
  this.ctx.players.forEach((p,i)=>{
   const x=playerX(i,n),c=this.character(p.id,this.field,x,.32,6.45)
   c.root.scale.setScalar(n>4?1.05:1.32);c.setFacing(Math.PI)
   box(this.field,1.75,.045,1.86,p.hex,x,.32,6.35)
   const g=boomerang(p.hex);g.visible=false;this.field.add(g);this.discs.set(p.id,g)
   const trail:Array<THREE.Mesh>=[]
   for(let j=0;j<9;j++){
    const m=new THREE.Mesh(new THREE.SphereGeometry(.15,8,6),new THREE.MeshBasicMaterial({color:0xfff0b8,transparent:true,opacity:.46*(1-j/9),depthWrite:false}))
    m.visible=false;this.field.add(m);trail.push(m)
   }
   this.trails.set(p.id,trail)
  })
  this.logic.targets.forEach(t=>{
   const g=new THREE.Group()
   t.parts.forEach((_,i)=>{const part=cactusBall(i===t.parts.length-1);part.position.y=segmentY(t,i);g.add(part)})
   this.field.add(g);this.towers.push(g)
  })
  // Preallocate debris to avoid allocation and disposal per hit.
  for(let i=0;i<20;i++){const group=cactusBall(i%4===0);group.visible=false;this.field.add(group);this.debris.push({group,at:-10,origin:new THREE.Vector3(),velocity:new THREE.Vector3(),spin:i%2?1:-1})}
 }
 protected play(i:PlayerInput){
  if(i.inputType!=='swing')return
  if(this.logic.fire(i.playerId,this.now,power(i.inputData?.power))){
   this.last.set(i.playerId,this.now);this.chars.get(i.playerId)?.setAnimation('attack',2.4)
   this.ctx.audio.whoosh()
   this.prompt(i.playerId,'飛鏢飛行中',this.logic.scores[i.playerId]+' 分')
  }
 }
 private impact(q:Impact,now:number){
  this.flash.set(q.target,now)
  const d=this.debris.find(d=>!d.group.visible)??this.debris.reduce((a,b)=>a.at<b.at?a:b)
  d.at=now;d.origin.set(q.x,q.y,q.z)
  d.velocity.set(Math.sign(q.vx||1)*2.1,3.6+q.points*.4,Math.sign(q.vz||-1)*3.8)
  d.group.visible=true;d.group.position.copy(d.origin);d.group.scale.setScalar(1)
  this.particles.spawnSparks(q.x,q.y,q.z,q.head?0xffdf68:0xffedb7,q.head?22:12)
  this.particles.spawnDust(q.x,Math.max(.1,q.y-.22),q.z,q.head?8:4)
  if(q.head)this.particles.spawnConfetti(q.x,q.y+.4,q.z,10)
  this.pops.push({at:now,points:q.points,pos:new THREE.Vector3(q.x,q.y+.7,q.z)})
 }
 protected simulate(dt:number,now:number){
  const flying=new Set(this.logic.flights.map(f=>f.id))
  this.logic.step(dt,now)
  for(const q of this.logic.impacts)this.impact(q,now)
  if(this.logic.impacts.length){
   this.ctx.audio.hit()
   if(this.logic.impacts.some(q=>q.head))this.ctx.audio.success()
   for(const id of new Set(this.logic.impacts.map(q=>q.id)))this.prompt(id,'命中！',this.logic.scores[id]+' 分')
  }
  for(const id of flying)if(!this.logic.flights.some(f=>f.id===id)){
   this.ctx.audio.beep(580,.045,'triangle',.025)
   this.prompt(id,now<DURATION?'可以再次投擲！':'時間到！',this.logic.scores[id]+' 分')
  }
 }
 protected renderGame(dt:number,now:number){
  this.logic.targets.forEach((t,i)=>{
   const g=this.towers[i],age=now-(this.flash.get(i)??-10)
   g.position.set(t.x,0,t.z)
   g.rotation.z=age<.22?Math.sin(age*45)*.1*(1-age/.22):Math.sin(now*4+i)*.035
   g.children.forEach((m,j)=>{m.visible=t.parts[j];const y=segmentY(t,j);m.position.y=dt>0?THREE.MathUtils.lerp(m.position.y,y,Math.min(1,dt*18)):y;m.scale.setScalar(age<.12?1+.11*(1-age/.12):1)})
  })
  for(const [id,g] of this.discs){
   const f=this.logic.flights.find(v=>v.id===id),trail=this.trails.get(id)!
   g.visible=!!f
   if(f){
    const p=trajectory(f,now);g.position.set(p.x,p.y,p.z);g.rotation.y=(now-f.start)*29
    for(let j=0;j<trail.length;j++){const at=now-(j+1)*.014,m=trail[j];m.visible=at>=f.start;if(m.visible){const v=trajectory(f,at);m.position.set(v.x,v.y,v.z);m.scale.setScalar(1-j*.065)}}
   }else{
    trail.forEach(m=>m.visible=false)
    if(now-(this.last.get(id)??-10)>.3)this.chars.get(id)?.setAnimation('idle')
   }
  }
  for(const d of this.debris){
   const age=now-d.at;d.group.visible=age>=0&&age<.68
   if(d.group.visible){
    d.group.position.copy(d.origin).addScaledVector(d.velocity,age);d.group.position.y-=8*age*age
    d.group.rotation.set(age*d.spin*9,age*6,age*d.spin*7);d.group.scale.setScalar(Math.max(.05,1-Math.max(0,age-.25)/.43))
   }
  }
  this.pops=this.pops.filter(p=>now-p.at<.8)
 }
 protected cameraTargets():three.CameraTarget[]{
  const list:three.CameraTarget[]=[]
  const n=this.ctx.players.length
  this.ctx.players.forEach((p,i)=>list.push({id:p.id,x:playerX(i,n),y:0.3,z:6.45,height:2.0,radius:1.2,weight:1.4,active:true}))
  this.logic.targets.forEach((t,i)=>{if(t.parts.some(Boolean))list.push({id:`t${i}`,x:t.x,y:0,z:t.z,height:2.5,radius:1.1,weight:0.8,active:true})})
  return list
 }
 protected scores(){return this.logic.scores}
 protected teams(){return Object.fromEntries(this.ctx.players.map(p=>[p.id,'coop']))}
 protected isOver(){return this.now>=DURATION+FLIGHT}
 protected extraHud(g:CanvasRenderingContext2D){
  const sum=Object.values(this.logic.scores).reduce((a,b)=>a+b,0)
  draw.roundRect(g,760,97,400,68,22,'rgba(43,29,23,.84)','#eac16d',3)
  draw.text(g,'全隊 '+sum+' 分',960,131,36,'#fff2c6')
  for(const p of this.pops){
   const age=this.now-p.at
   this.projected.copy(p.pos);this.projected.y+=age*1.1;this.projected.project(this.engine.camera)
   if(Math.abs(this.projected.x)>1||Math.abs(this.projected.y)>1)continue
   g.save();g.globalAlpha=Math.min(1,(.8-age)*4);g.font='900 '+(p.points===this.logic.headPoints?68:48)+'px sans-serif';g.textAlign='center';g.lineWidth=9;g.strokeStyle='#603b25';g.fillStyle=p.points===this.logic.headPoints?'#ffe068':'#ffffff'
   const x=(this.projected.x+1)*960,y=(1-this.projected.y)*540
   g.strokeText('+'+p.points,x,y);g.fillText('+'+p.points,x,y);g.restore()
  }
 }
}
export default defineGame({gameId:'114-returning-disc',thumbnail:'🪃',instructions: ({ headPoints }) => [
    '往前揮手機投出迴力鏢，也能按住蓄力再放開。',
    headPoints ? `力道決定高度。打中身體 1 分，頭部 ${headPoints} 分。` : '力道決定高度。打中身體 1 分，打中頭部分數更高。',
    '全隊一起得分！時間到，已飛出去的鏢也算。',
  ],controller:{type:'swing',swingDirection:'any',safetyNotice:true},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
