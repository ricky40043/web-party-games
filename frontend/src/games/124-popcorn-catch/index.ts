import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder,mesh,mat,clamp} from '@/sdk/expansion-round'
import {PopcornLogic,RADIUS,WARNING} from './logic'
type DropRig={root:THREE.Group;corn:THREE.Group;rock:THREE.Mesh;shadow:THREE.Mesh}
class Game extends ExpansionRound{
 private logic!:PopcornLogic
 private drops:DropRig[]=[]
 private cups=new Map<string,{top:number;cup:THREE.Group;contents:THREE.Mesh[]}>()
 constructor(ctx:GameContext){super(ctx,'爆米花搶接大戰','接爆米花｜避開紅色落石影子')}
 protected setup(){
  this.logic=new PopcornLogic(this.ctx.players.map(p=>p.id),this.ctx.random, undefined, (this.ctx.options?.stunMs ?? 1000) / 1000)
  cylinder(this.field,RADIUS+.5,.6,0xa77a4a,0,-.3,0);cylinder(this.field,RADIUS,.12,0xe6ba76,0,.02,0)
  for(let k=0;k<32;k++){const a=k*Math.PI/16;const m=box(this.field,1.1,.42,.55,0xc99760,Math.cos(a)*(RADIUS+.28),.21,Math.sin(a)*(RADIUS+.28));m.rotation.y=-a+Math.PI/2}
  for(let k=0;k<18;k++){const a=k*Math.PI/9;const m=box(this.field,.68,.13,.36,k%2?0xfce7b2:0xdf9153,Math.cos(a)*(RADIUS+.1),.44,Math.sin(a)*(RADIUS+.1));m.rotation.y=-a}
  for(const x of [-8.9,0,8.9]){const mound=mesh(this.field,new THREE.ConeGeometry(2.1,3.4,12),mat(0x9b6848),x,1.4,-9.3);mound.rotation.z=x===0?0:.12;const top=cylinder(this.field,.8,.45,0x6c4433,x,3,-9.3);top.rotation.z=.1;for(let j=0;j<4;j++)ball(this.field,.25,0xffc266,x+(j-1.5)*.32,3.25,-9.2)}
  for(const p of this.ctx.players){const c=this.character(p.id),cup=new THREE.Group();cup.position.set(0,1.9,.15);c.root.add(cup)
   mesh(cup,new THREE.CylinderGeometry(.55,.38,.55,14,1,true),new THREE.MeshStandardMaterial({color:p.hex,side:THREE.DoubleSide,roughness:.5}),0,.15,0)
   cylinder(cup,.4,.09,0xfff4d6,0,-.12,0)
   const rim=mesh(cup,new THREE.TorusGeometry(.55,.055,6,20),mat(0xfff8e6),0,.43,0);rim.rotation.x=Math.PI/2
   const contents=Array.from({length:10},(_,j)=>ball(cup,.17,0xffeb9c,Math.cos(j*2.4)*.29,.22+Math.floor(j/5)*.16,Math.sin(j*2.4)*.29))
   this.cups.set(p.id,{top:2.12,cup,contents})
  }
  for(let i=0;i<20;i++){
   const root=new THREE.Group();this.field.add(root);root.visible=false
   const corn=new THREE.Group();root.add(corn);for(const [x,y,z] of [[0,0,0],[.16,.02,0],[-.14,.09,.02],[.02,.15,.14]])ball(corn,.18,0xffeb9c,x,y,z)
   const rock=mesh(root,new THREE.IcosahedronGeometry(.43,0),mat(0x6f3b35))
   const shadow=mesh(this.field,new THREE.CircleGeometry(1,24),new THREE.MeshBasicMaterial({color:0x5e4831,transparent:true,opacity:.4,depthWrite:false}));shadow.rotation.x=-Math.PI/2;shadow.visible=false
   this.drops.push({root,corn,rock,shadow})
  }
  this.camPos.set(0,20,25);this.camLook.set(0,.4,0)
 }
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.setStick(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y))}
 protected simulate(dt:number,now:number){
  for(const e of this.logic.step(dt,now)){
   if(e.rock){this.ctx.audio.fail();this.chars.get(e.id)?.setAnimation('hit');this.spark(e.id,e.drop.x,1.4,e.drop.y,0xf97316,13);this.particles.spawnDust(e.drop.x,.3,e.drop.y,5)}
   else {this.ctx.audio.score();this.spark(e.id,e.drop.x,2.3,e.drop.y,0xffeb9c,7)}
   this.prompt(e.id,e.rock?'落石！損失一半！':'接到了！',this.logic.players[e.id].score+' 顆')
  }
 }
 protected renderGame(_dt:number,now:number){
  this.drops.forEach((r,i)=>{const d=this.logic.active[i];r.root.visible=!!d;r.shadow.visible=!!d;if(!d)return
   const u=clamp(1-(d.land-now)/WARNING,0,1);r.root.position.set(d.x,2.25+7*(1-u*u),d.y);r.root.rotation.set(u*5,u*7,u*2)
   r.rock.visible=d.rock;r.corn.visible=!d.rock;r.shadow.position.set(d.x,.095,d.y);r.shadow.scale.setScalar((d.rock?1.1:.8)*(.45+.55*u));(r.shadow.material as THREE.MeshBasicMaterial).color.setHex(d.rock?0xc1292e:0x7d633f)
  })
  for(const [id,c] of this.chars){const p=this.logic.players[id],cup=this.cups.get(id)!;c.root.position.set(p.x,.08,p.y);const speed=Math.hypot(p.vx,p.vy);if(speed>.15)c.setFacing(Math.atan2(p.vx,p.vy));c.setAnimation(now<p.stunUntil?'hit':speed>.2?'run':'idle');cup.top+=(Math.max(2.12,(c.shoulderHeight??1.35)*1.28+.36)-cup.top)*.05;cup.cup.position.y=cup.top;cup.cup.rotation.z=now<p.stunUntil?Math.sin(now*20)*.3:0;cup.contents.forEach((m,j)=>m.visible=j<Math.min(10,p.score))}
  this.engine.canvas.dataset.previewPopcorn=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),drops:this.logic.active.map(d=>({x:d.x,y:d.y,rock:d.rock,land:d.land})),now})
 }
 protected scores(){return this.logic.scores()}
 protected disconnect(id:string){this.logic.clear(id)}
 protected reconnect(id:string){this.prompt(id,'接爆米花、避落石',this.logic.players[id].score+' 顆')}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'黃色落物得分，紅影落石扣半',960,126,29,'#fef08a')}
}
export default defineGame({gameId:'124-popcorn-catch',thumbnail:'🍿',instructions:['用手機搖桿移動，跑到爆米花落點下面接住。','地面影子預告落點；紅色影子是落石，砸中會扣掉一半爆米花並暈眩一秒。','30秒內接到最多爆米花的人獲勝。'],controller:{type:'joystick'},scoring:{unit:'顆'},create:ctx=>new Game(ctx)})
