import { createTree } from '@/sdk/three/stage'
import * as THREE from 'three'
import { defineGame, draw, type GameContext, type PlayerInput } from '@/sdk'
import { ExpansionRound, ball, cylinder } from '@/sdk/expansion-round'
import { FIRST_WAIT, SleepLogic } from './logic'
class Game extends ExpansionRound{
 private logic!:SleepLogic
 private bear=new THREE.Group()
 private head=new THREE.Group()
 private eyes:THREE.Mesh[]=[]
 private spots=new Map<string,THREE.Vector3>()
 private petAt=-Infinity
 private wakeAt=-Infinity
 constructor(ctx:GameContext){super(ctx,'別吵醒睡熊','輪到你才輕揮｜吵醒睡熊分數歸零')}
 protected setup(){
  this.logic=new SleepLogic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.options?.turnSeconds)
  cylinder(this.field,10,.45,0x527b47,0,-.28,0)
  cylinder(this.field,4.4,.2,0xe2bd83,0,.02,0)
  for(let k=0;k<12;k++){const a=k*Math.PI/6;const flower=ball(this.field,.18,k%2?0xf9a8d4:0xfde68a,8.1*Math.cos(a),.16,8.1*Math.sin(a));flower.scale.y=.5}
  for(let i=0;i<12;i++){const a=i*Math.PI/6,x=9*Math.cos(a),z=9*Math.sin(a);this.field.add(createTree(x,z,z>5?.56:.91))}
  this.field.add(this.bear)
  const body=ball(this.bear,1.35,0x9b7457,0,1.05,-.25);body.scale.set(1.4,.82,1.05)
  const belly=ball(this.bear,.77,0xe7cbad,0,.88,1.03);belly.scale.set(1,.7,.35)
  this.head.position.set(0,1.65,1.12);this.bear.add(this.head)
  ball(this.head,.77,0xa67c5a)
  for(const x of [-.56,.56]){ball(this.head,.29,0xa67c5a,x,.55,0);ball(this.head,.16,0xd7b49b,x,.56,.18)}
  ball(this.head,.29,0xe7cbad,0,-.23,.66);ball(this.head,.12,0x302923,0,-.15,.9)
  for(const x of [-.28,.28]){const eye=ball(this.head,.105,0x271e1a,x,.08,.68);eye.scale.y=.12;this.eyes.push(eye)}
  for(const x of [-1.15,1.15]){const paw=ball(this.bear,.45,0x9b7457,x,.32,1.2);paw.scale.set(1,.6,1.3)}
  this.ctx.players.forEach((p,i)=>{const a=-Math.PI/2+i*2*Math.PI/this.ctx.players.length,x=6.5*Math.cos(a),z=6.5*Math.sin(a);const c=this.character(p.id,this.field,x,0,z);c.setFacing(Math.atan2(-x,-z));this.spots.set(p.id,new THREE.Vector3(x,0,z));cylinder(this.field,.7,.08,p.hex,x,.04,z)})
  this.camPos.set(0,14.5,25);this.camLook.set(0,.8,0)
 }
 private sync(){for(const p of this.ctx.players)this.prompt(p.id,this.logic.wokenBy?'睡熊醒了！':p.id===this.logic.current?'輪到你，輕揮摸摸牠！':'等待其他玩家',this.logic.points[p.id]+' 分',!!this.logic.wokenBy||p.id!==this.logic.current)}
 protected begin(){this.sync()}
 protected play(i:PlayerInput){if(i.inputType!=='swing')return;if(this.logic.pet(i.playerId,this.now)){this.petAt=this.now;this.ctx.audio.tick();this.chars.get(i.playerId)?.setAnimation('swing',1.4);if(this.logic.wokenBy){this.wakeAt=this.now;this.ctx.audio.fail();this.spark(i.playerId,0,2,1,0xff7043,14);this.chars.get(i.playerId)?.setAnimation('hit')}else {this.ctx.audio.score();this.spark(i.playerId,0,2.35,1.15,0xfde68a,5)}this.sync()}}
 protected simulate(_dt:number,now:number){if(this.logic.step(now)){this.ctx.audio.beep(540,.08);this.sync()}}
 protected renderGame(dt:number,now:number){const alert=this.logic.warning,awake=!!this.logic.wokenBy;const age=now-this.petAt
  this.bear.scale.y=1+Math.sin(now*2)*.035+(awake?.18:0)
  this.head.rotation.z=awake?Math.sin(now*20)*.22:alert?Math.sin(now*9)*.08:Math.max(0,1-age/.3)*.1
  this.eyes.forEach((eye,j)=>eye.scale.y=awake?1:alert===2||alert===1&&j===0?.8:.12)
  if(awake)this.bear.rotation.y=Math.sin(now*8)*.14
  this.chars.forEach((c,id)=>{const home=this.spots.get(id)!;const target=id===this.logic.current&&!awake?home.clone().multiplyScalar(.48):home;c.root.position.lerp(target,Math.min(1,dt*6));c.setFacing(Math.atan2(-c.root.position.x,-c.root.position.z));if(id!==this.logic.current||age>.35)c.setAnimation(awake&&id===this.logic.wokenBy?'lose':'idle')})
 }
 protected scores(){return this.logic.points}
 protected isOver(){return (this.logic.wokenBy!==null&&this.now-this.wakeAt>=1.1)||super.isOver()}
 protected reconnect(){this.sync()}
 protected extraHud(g:CanvasRenderingContext2D){const id=this.logic.current;draw.statusLine(g,this.logic.wokenBy?(this.ctx.player(this.logic.wokenBy)?.name??'玩家')+' 吵醒睡熊！':(this.ctx.player(id)?.name??'玩家')+' 的回合 '+Math.max(0,this.logic.deadline-this.now).toFixed(1)+' 秒',32,['熟睡中','一隻眼睜開…','睡熊開始躁動！'][this.logic.warning])}
}
export default defineGame({gameId:'117-sleepy-bear',thumbnail:'🐻',instructions: ({ turnSeconds }) => [
    `輪到你就輕揮手機或按一下。${FIRST_WAIT} 秒內沒摸就換人。`,
    turnSeconds ? `摸完第一下，還有 ${turnSeconds} 秒可以摸。每下得 1 分。` : '摸完第一下就開始倒數。每下得 1 分。',
    '熊睜眼就小心！吵醒牠的人歸零，其他人比分數。',
  ],controller:{type:'swing',swingDirection:'any',safetyNotice:true},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
