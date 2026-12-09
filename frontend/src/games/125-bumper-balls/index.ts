import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder,mesh,mat,clamp} from '@/sdk/expansion-round'
import {BallArenaLogic,BALL_RADIUS} from './logic'
class Game extends ExpansionRound{
 private logic!:BallArenaLogic
 private rigs=new Map<string,{root:THREE.Group;orb:THREE.Group;prevX:number;prevY:number}>()
 private finishAt:number|null=null
 constructor(ctx:GameContext){super(ctx,'碰碰球淘汰賽','用慣性推落對手｜注意固定平台邊緣')}
 protected setup(){
  this.logic=new BallArenaLogic(this.ctx.players.map(p=>p.id),this.ctx.duration, (this.ctx.options?.maxSpeed ?? 72) / 10)
  const r=this.logic.radius
  cylinder(this.field,r,.6,0x55627a,0,-.3,0)
  cylinder(this.field,r-.15,.09,0x9da8ba,0,.045,0)
  const stripe=mesh(this.field,new THREE.TorusGeometry(r-.24,.105,8,64),mat(0xfbbf24),0,.105,0);stripe.rotation.x=Math.PI/2
  const inner=mesh(this.field,new THREE.TorusGeometry(r*.61,.045,6,48),mat(0xe2e8f0),0,.1,0);inner.rotation.x=Math.PI/2
  for(let k=0;k<12;k++){const a=k*Math.PI/6;const mark=box(this.field,.5,.025,.18,k%2?0xffdb8b:0xf8fafc,Math.cos(a)*r*.86,.105,Math.sin(a)*r*.86);mark.rotation.y=-a}
  for(let j=0;j<24;j++){const a=j*Math.PI/12,b=box(this.field,.72,.34,.28,0x44526b,Math.cos(a)*(r-.1),-.18,Math.sin(a)*(r-.1));b.rotation.y=-a}
  // Original sky arena and decorative floating supports; no Nintendo assets.
  for(let k=0;k<7;k++){const a=k*Math.PI*2/7;const support=mesh(this.field,new THREE.ConeGeometry(1.05,3.1,5),mat(0x70819b),Math.cos(a)*(r-1.4),-1.7,Math.sin(a)*(r-1.4));support.rotation.x=Math.PI}
  for(const p of this.ctx.players){const s=this.logic.riders[p.id],root=new THREE.Group(),orb=new THREE.Group();root.position.set(s.x,0,s.y);this.field.add(root);root.add(orb);orb.position.y=BALL_RADIUS+.08
   ball(orb,BALL_RADIUS,p.hex)
   const band=mesh(orb,new THREE.TorusGeometry(BALL_RADIUS-.02,.055,8,28),mat(0xf8fafc));band.rotation.x=Math.PI/2
   const band2=mesh(orb,new THREE.TorusGeometry(BALL_RADIUS-.02,.055,8,28),mat(0x334155));band2.rotation.y=Math.PI/2
   const c=this.character(p.id,root,0,2*BALL_RADIUS+.08,0);c.root.scale.setScalar(.76)
   this.rigs.set(p.id,{root,orb,prevX:s.x,prevY:s.y})
  }
  this.camPos.set(0,r*2.15+4,r*2.8+4);this.camLook.set(0,.6,0)
 }
 protected play(i:PlayerInput){if(i.inputType==='axis'&&this.finishAt===null)this.logic.setStick(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y))}
 protected simulate(dt:number,now:number){
  if(this.finishAt!==null)return
  const e=this.logic.step(dt,now)
  for(const hit of e.bumps)if(hit.impact>1.8){this.spark(hit.a,hit.x,1,hit.y,0xfef08a,Math.min(10,Math.ceil(hit.impact*2)));this.ctx.audio.hit()}
  for(const id of e.falls){const p=this.logic.riders[id];this.particles.spawnDust(p.x,.1,p.y,5);this.ctx.audio.fail();this.prompt(id,'掉出平台，已淘汰','出局',true)}
  if(this.logic.over(now)){this.finishAt=now;for(const p of this.ctx.players)this.prompt(p.id,this.logic.riders[p.id].outAt===null?'存活！':'已出局',undefined,true)}
 }
 protected renderGame(_dt:number,now:number){
  for(const [id,r] of this.rigs){const s=this.logic.riders[id],out=s.outAt,age=out===null?0:Math.max(0,now-out)
   r.root.visible=out===null||age<1.25
   r.root.position.set(s.x+(out===null?0:s.vx*age*.5),out===null?0:-age*age*5,s.y+(out===null?0:s.vy*age*.5))
   const dx=s.x-r.prevX,dz=s.y-r.prevY;const length=Math.hypot(dx,dz)
   if(length>1e-6)r.orb.rotateOnWorldAxis(new THREE.Vector3(dz,0,-dx).normalize(),length/BALL_RADIUS)
   r.prevX=s.x;r.prevY=s.y
   const c=this.chars.get(id)!;if(Math.hypot(s.vx,s.vy)>.15)c.setFacing(Math.atan2(s.vx,s.vy));c.root.rotation.z=clamp(-s.vx*.035,-.23,.23);c.setAnimation(out!==null?'lose':Math.hypot(s.vx,s.vy)>.4?'run':'idle')
  }
  this.engine.canvas.dataset.previewBumper=JSON.stringify({radius:this.logic.radius,players:this.ctx.players.map(p=>{const s=this.logic.riders[p.id];return s.outAt===null?s:null})})
 }
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>[p.id,this.logic.riders[p.id].outAt===null?'存活':this.logic.riders[p.id].outAt!.toFixed(1)+' 秒']))}
 protected isOver(){return this.finishAt!==null&&this.now-this.finishAt>=1.15||this.now>=this.ctx.duration+1.15}
 protected disconnect(id:string){this.logic.clear(id)}
 protected reconnect(id:string){this.prompt(id,this.logic.riders[id].outAt===null?'繼續推擠！':'已淘汰',undefined,this.logic.riders[id].outAt!==null||this.finishAt!==null)}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'剩餘 '+this.logic.survivors.length+' 人',960,126,32,'#fef08a')}
}
export default defineGame({gameId:'125-bumper-balls',thumbnail:'🔴',instructions:['用手機搖桿滾動大球，利用速度與慣性推擠對手。','不要衝過圓台邊緣；掉下去立即淘汰，沒有重生或額外衝刺鍵。','最後留在平台上的人獲勝，60秒仍有多人則平手。'],controller:{type:'joystick'},scoring:{unit:'生存分'},create:ctx=>new Game(ctx)})
