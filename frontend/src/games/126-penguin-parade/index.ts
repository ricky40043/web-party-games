import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,mesh,mat} from '@/sdk/expansion-round'
import {ParadeLogic,W,H} from './logic'
function penguin(){
 const g=new THREE.Group(),body=ball(g,.47,0x273b56,0,.56,0);body.scale.set(.87,1.25,.91)
 const belly=ball(g,.36,0xfff5e0,-.27,.53,0);belly.scale.set(.55,1.25,1)
 ball(g,.34,0x273b56,0,1.03,0)
 for(const z of [-.19,.19]){ball(g,.08,0xf8fafc,-.27,1.08,z);ball(g,.038,0x182235,-.33,1.08,z);const foot=ball(g,.16,0xf59e42,-.12,.09,z);foot.scale.set(1.6,.4,.8)}
 const beak=mesh(g,new THREE.ConeGeometry(.13,.26,6),mat(0xf59e42),-.35,.93,0);beak.rotation.z=Math.PI/2
 for(const z of [-.4,.4]){const wing=ball(g,.19,0x36536d,.06,.55,z);wing.scale.set(.7,1.5,.55)}
 return g
}
class Game extends ExpansionRound{
 private logic!:ParadeLogic
 private pool:THREE.Group[]=[]
 private finished:number|null=null
 constructor(ctx:GameContext){super(ctx,'企鵝大推擠','找企鵝間的空隙｜別被推進海裡')}
 protected setup(){
  this.logic=new ParadeLogic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.waveIntervalPercent)
  box(this.field,38,.22,24,0x237ba1,0,-.62,0)
  box(this.field,2*W,.58,2*H,0xa5d6e9,0,-.31,0);box(this.field,2*W,.07,2*H,0xe8f7fc,0,.02,0)
  for(let i=0;i<12;i++){const x=-W+1+(i%6)*2.8,z=i<6?-H+.7:H-.7;box(this.field,1.8,.025,.07,0xa4c9de,x,.072,z)}
  for(let j=0;j<10;j++){const x=(j-4.5)*3.2,z=j%2?-H-2:H+2;const ice=mesh(this.field,new THREE.IcosahedronGeometry(.75,0),mat(0xc9f1fc),x,-.37,z);ice.scale.set(1.5,.35,.8)}
  for(const z of [-3.4,0,3.4]){
   const dome=ball(this.field,1.45,0xc0dfed,W+1.4,.4,z);dome.scale.set(1,1.15,1)
   const door=box(this.field,.15,1.05,.98,0x39596e,W+.08,.48,z);door.rotation.z=0
  }
  for(const p of this.ctx.players)this.character(p.id)
  for(let i=0;i<48;i++){const g=penguin();g.visible=false;this.field.add(g);this.pool.push(g)}
  this.camPos.set(0,18.5,26);this.camLook.set(0,.5,0)
 }
 protected play(i:PlayerInput){if(i.inputType==='axis'&&this.finished===null)this.logic.set(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y))}
 protected simulate(dt:number,now:number){
  if(this.finished!==null)return
  for(const id of this.logic.step(dt,now)){const p=this.logic.players[id];this.ctx.audio.fail();this.spark(id,p.x,.15,p.y,0x90e0ef,15);this.particles.spawnDust(p.x,.05,p.y,4);this.prompt(id,'落水淘汰','出局',true)}
  if(this.logic.over(now)){this.finished=now;this.ctx.sendToPlayers({locked:true,prompt:'回合結束！'})}
 }
 protected renderGame(_dt:number,now:number){
  this.pool.forEach((g,i)=>{const p=this.logic.penguins[i];g.visible=!!p;if(!p)return;const scale=p.r/.47;g.scale.setScalar(scale);g.position.set(p.x,Math.abs(Math.sin(now*12+p.id))*.07,p.y);g.rotation.z=Math.sin(now*9+p.id)*.09})
  for(const [id,c] of this.chars){const p=this.logic.players[id],age=p.outAt===null?0:Math.max(0,now-p.outAt);c.root.visible=p.outAt===null||age<1.1;c.root.position.set(p.x-age*1.4,.07-age*age*3,p.y);if(Math.hypot(p.vx,p.vy)>.2)c.setFacing(Math.atan2(p.vx,p.vy));c.setAnimation(p.outAt!==null?'lose':Math.hypot(p.vx,p.vy)>.3?'run':'idle')}
  this.engine.canvas.dataset.previewParade=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),penguins:this.logic.penguins.map(p=>({x:p.x,y:p.y,r:p.r}))})
 }
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>[p.id,this.logic.players[p.id].outAt===null?'存活':this.logic.players[p.id].outAt!.toFixed(1)+' 秒']))}
 protected isOver(){return this.finished!==null&&this.now-this.finished>=1.1||this.now>=this.ctx.duration+1.1}
 protected disconnect(id:string){this.logic.clear(id)}
 protected reconnect(id:string){this.prompt(id,'躲開企鵝！',undefined,this.logic.players[id].outAt!==null||this.finished!==null)}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'剩餘 '+this.logic.alive.length+' 人',960,126,32,'#fef08a')}
}
export default defineGame({gameId:'126-penguin-parade',thumbnail:'🐧',instructions:['用手機搖桿移動，在企鵝群之間找空隙。','企鵝從右往左走，越接近水面越快；大企鵝更難閃避。','掉下冰台即淘汰，最後存活者或30秒仍存活者獲勝。'],controller:{type:'joystick'},scoring:{unit:'生存分'},create:ctx=>new Game(ctx)})
