import { duelLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"守門員極限攻防","射手蓄力再射｜守門員左右移動與跳擋")}
 private balls:THREE.Mesh[]=[];private aim=new Map<string,THREE.Mesh>();private goalBall=new Map<string,THREE.Mesh>()
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.goalPercent);this.arena(14,12,0x5ca678);for(let i=0;i<6;i++)box(this.field,12,.025,1.8,i%2?0x67b482:0x59a575,0,.005,i*1.8-4.5);for(const x of [-5.4,5.4]){box(this.field,.075,.05,10,0xf6f2dc,x,.06,0);box(this.field,.14,2.7,.14,0xf6f2dc,x,1.4,-4.1)}box(this.field,10.95,.14,.14,0xffffff,0,2.74,-4.1);for(let i=0;i<19;i++)box(this.field,.026,2.65,.025,0xe0eae8,i*.6-5.4,1.35,-4.85);for(let i=0;i<6;i++)box(this.field,10.8,.024,.025,0xe0eae8,0,.5*i+.08,-4.85);this.characters(.8);for(const id of this.logic.crew){const color=this.ctx.player(id)?.hex??'#ffffff';const m=mesh(this.field,new THREE.TorusGeometry(.36,.045,8,24),mat(color));this.aim.set(id,m);this.goalBall.set(id,ball(this.field,.28,0xf6f3e8))}for(let i=0;i<44;i++){const m=ball(this.field,.22,0xf6f3e8);for(const a of [0,2.1,4.2]){const spot=ball(m,.1,0x273348,Math.sin(a)*.17,.13,Math.cos(a)*.17);spot.scale.set(1,.34,1)}this.balls.push(m)}this.camPos.set(0,13,22);this.camLook.set(0,1,0)}
 private previousGoals=0
 private previousBlocks=0
 protected renderGame(_dt:number,now:number){if(this.started&&this.logic.goals>this.previousGoals){this.particles.spawnConfetti(0,1.8,-4,18);this.particles.spawnSparks(0,1,-4,0xffdf79,8)}if(this.started&&this.logic.blocked>this.previousBlocks){const p=this.logic.players[this.logic.solo];this.particles.spawnSparks(p.x,.85,-3.8,0xa5e4f6,9)}this.previousGoals=this.logic.goals;this.previousBlocks=this.logic.blocked;const goalie=this.logic.players[this.logic.solo],jump=this.logic.jumpUntil-now;this.actor(this.logic.solo,goalie.x,jump>0?Math.sin(jump/.55*Math.PI)*1.4:.05,-3.8,now);if(jump>0)this.chars.get(this.logic.solo)!.setAnimation('jump');for(const [i,id] of this.logic.crew.entries()){const p=this.logic.players[id],x=(i-(this.logic.crew.length-1)/2)*1.45,c=this.chars.get(id)!;c.root.position.set(x,.05,3.5);c.setFacing(Math.PI);c.setAnimation(this.logic.charge[id]>=0?'idle':now-p.last<.25?'attack':'idle');const m=this.aim.get(id)!;m.position.set(p.x,.65,-4);this.goalBall.get(id)!.position.set(x,.28,2.75)}this.balls.forEach((m,i)=>{const q=this.logic.shots[i];m.visible=!!q;if(q){const f=Math.min(1,Math.max(0,(now-q.start)/(q.land-q.start)));m.position.set(q.from+(q.x-q.from)*f,.27+(q.high?1.65:0.35)*Math.sin(f*Math.PI/2)+.35*Math.sin(f*Math.PI),3.2-f*7);m.rotation.x=now*8}});this.snapshot(now,{solo:this.logic.solo,goals:this.logic.goals,target:this.logic.target,charge:this.logic.charge,shots:this.logic.shots,jumpUntil:this.logic.jumpUntil})}
 protected status(id:string){return id===this.logic.solo?'守門員｜跳起擋高球':this.logic.charge[id]>=0?'蓄力 '+Math.min(100,Math.round((this.now-this.logic.charge[id])/.8*100))+'%｜再按射出':'瞄準後按蓄力'}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'進球 '+this.logic.goals+'/'+this.logic.target+'　｜　守門員撲救 '+this.logic.blocked)}
 protected details() { return duelLabels(this.logic, '守門員', '射手隊') }
 protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"202-goal-barrage",thumbnail:"⚽",instructions:["射手左右調整瞄準點，按一次開始蓄力，再按一次射門；蓄力較久會射高球。","守門員左右移動擋低球，按鍵跳起擋高球；同時到達的球可能互相抵消。","射手隊達成目標進球數立即勝，30秒內未達成則守門員勝。"],controller:{"type":"joystick","actionButton":"射門／跳擋"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
