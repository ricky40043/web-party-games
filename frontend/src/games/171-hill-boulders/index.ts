import { soloLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder} from '@/sdk/expansion-round'
import {Logic} from './logic'
class Game extends ExpansionRound{
 private logic!:Logic;private rocks:THREE.Mesh[]=[];private cannon!:THREE.Group
 constructor(ctx:GameContext){super(ctx,'山坡滾石攻防','攀登隊向上跑｜山頂守衛放滾石')}
 private h(y:number){return Math.max(0,y)*.29}
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.launchMs ?? 650) / 1000);const slope=box(this.field,10,.35,21.85,0xd5ad6e,0,2.9,-10);slope.rotation.x=Math.atan(.29);for(let y=0;y<=20;y+=2){box(this.field,9.8,.045,.08,0xeed9ad,0,this.h(y)+.2,-y);for(const x of [-5,5])box(this.field,.3,.6,2,0x927554,x,this.h(y)+.2,-y)}box(this.field,11,.5,2.3,0x709a63,0,6,-21);this.cannon=new THREE.Group();this.field.add(this.cannon);cylinder(this.cannon,.66,.42,0x526b7a,0,.21,0);const barrel=cylinder(this.cannon,.46,1.3,0x405563,0,.76,.5);barrel.rotation.x=Math.PI/2;for(const id of this.logic.ids)this.character(id);for(let i=0;i<12;i++)this.rocks.push(ball(this.field,.62,0x776f64));this.camPos.set(0,27,19);this.camLook.set(0,3,-10)}
 protected begin(){for(const id of this.logic.ids)this.reconnect(id)}
 protected reconnect(id:string){this.prompt(id,id===this.logic.solo?'山頂守衛：左右＋放滾石':'攀登隊：向上爬、躲滾石')}
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.axis(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y));if(i.inputType==='press'&&this.logic.press(i.playerId,this.now)){this.ctx.audio.hit();const p=this.logic.players[i.playerId];this.particles.spawnDust(p.x,this.h(p.y)+.4,-p.y,5)}}
 protected simulate(dt:number,now:number){this.logic.step(dt,now)}
 protected disconnect(id:string){this.logic.axis(id,0,0)}
 protected renderGame(dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id],c=this.chars.get(id)!;c.root.position.set(p.x,this.h(p.y)+.22,-p.y);this.faceMove(c,p.dx,-p.dy);c.setAnimation(now<p.stun?'hit':Math.hypot(p.dx,p.dy)>.1?'run':'idle');if(id===this.logic.solo){this.cannon.position.set(p.x,6.3,-20.5)}}this.rocks.forEach((m,i)=>{const q=this.logic.rocks[i];m.visible=!!q;if(q){m.position.set(q.x,this.h(q.y)+.65,-q.y);m.rotation.x+=dt*12}});this.engine.canvas.dataset.previewHill=JSON.stringify({players:this.logic.ids.map(id=>({...this.logic.players[id],id})),solo:this.logic.solo,rocks:this.logic.rocks,now})}
 protected details() { return soloLabels(this.logic, !this.logic.reached, '山頂守衛', '攀登隊') }
 protected scores(){return this.logic.scores()}protected teams(){return this.logic.teamOf}protected isOver(){return this.logic.over()||super.isOver()}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'攀登隊最高 '+Math.max(...this.logic.ids.filter(id=>id!==this.logic.solo).map(id=>this.logic.players[id].y)).toFixed(1)+' / 20 m')}
}
export default defineGame({gameId:"171-hill-boulders",thumbnail:"🪨",instructions:["山頂玩家左右移動發射器，按鍵放滾石；可以利用牆壁反彈。","攀登隊用搖桿向上跑，碰到滾石會暈眩並滑退。","30秒內任一人到山頂則攀登隊勝，否則山頂守衛勝。"],controller:{"type":"joystick","actionButton":"放滾石"},scoring:{unit:"勝負"},create:ctx=>new Game(ctx)})
