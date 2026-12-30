import { redBlueLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,three,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,mesh,mat,cylinder,clamp} from '@/sdk/expansion-round'
import {Logic} from './logic'
class Game extends ExpansionRound{
 private logic!:Logic;private paddles=new Map<string,THREE.Mesh>();private puck!:THREE.Mesh;private side=new Map<string,{at:number;yaw:number}>()
 constructor(ctx:GameContext){super(ctx,'極速氣墊球團戰','上下擋球｜反彈加速｜率先達到目標球數勝')}
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.winGoals);box(this.field,18,.42,10.4,0x244b69,0,-.22,0);box(this.field,.12,.035,10,0xe0f2fe);const ring=mesh(this.field,new THREE.TorusGeometry(1.5,.055,6,48),mat(0xdbeafe),0,.025,0);ring.rotation.x=Math.PI/2;for(const y of [-5.2,5.2])box(this.field,18,.45,.24,0x9ac8df,0,.2,y);for(const x of [-9,9]){box(this.field,.22,.18,10,x<0?0xe35c79:0x45b4ff,x,.05,0);for(let k=0;k<7;k++)box(this.field,.08,.06,.35,0xe2e8f0,x,.15,(k-3)*1.4)}for(const id of this.logic.ids){const p=this.logic.players[id],color=p.team==='red'?0xf45c78:0x4caaff;this.paddles.set(id,box(this.field,.36,.64,p.half*2,color));const c=this.character(id);c.root.scale.setScalar(.6);c.setFacing(p.team==='red'?Math.PI/2:-Math.PI/2)}this.puck=cylinder(this.field,.28,.18,0xfbbf24,0,.16,0);this.camPos.set(0,22,18);this.camLook.set(0,0,0)}
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.axis(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y))}
 protected simulate(dt:number,now:number){const a=this.logic.goals.red+this.logic.goals.blue,x=this.logic.puck.x,y=this.logic.puck.y;this.logic.step(dt,now);if(a!==this.logic.goals.red+this.logic.goals.blue){this.ctx.audio.success();this.particles.spawnConfetti(x,1.5,-y,25);this.particles.spawnSparks(x,.5,-y,0x9ee9f7,12)}}
 protected disconnect(id:string){this.logic.axis(id,0,0)}
 /** Stand at the trailing end of the paddle and push it along its line of travel; swing round the outside when it reverses. */
 private push(id:string,c:three.PartyCharacter,p:{x:number;y:number;dy:number;half:number;team:string},dt:number){const reach=p.half+.42,s=this.side.get(id)??{at:0,yaw:p.team==='red'?Math.PI/2:-Math.PI/2};this.side.set(id,s)
  const dir=Math.abs(p.dy)>.1?-Math.sign(p.dy):0;if(dir){s.at+=clamp(-dir-s.at,-dt*8,dt*8);const d=(dir>0?0:Math.PI)-s.yaw;s.yaw+=Math.atan2(Math.sin(d),Math.cos(d))*Math.min(1,dt*14)}
  const at=(clamp(-p.y+s.at*reach,-4.8,4.8)+p.y)/reach;c.root.position.set(p.x+(p.team==='red'?-.52:.52)*Math.sqrt(Math.max(0,1-at*at)),0,-p.y+at*reach);c.setFacing(s.yaw)
  if(!dir){c.pin(null);c.setAnimation('idle');return}
  const spot=(x:number,y:number,z:number)=>this.field.localToWorld(new THREE.Vector3(x,y,z))
  if(Math.abs(at)<.9){ // going round (or squeezed against the rail): walk beside it, the near hand on its top edge
   const inner=p.team==='red'?1:-1,z=clamp(c.root.position.z,-p.y-p.half+.1,-p.y+p.half-.1)
   c.pin({[inner*dir>0?'leftHand':'rightHand']:{at:spot(p.x-inner*.12,.68,z),fingers:new THREE.Vector3(inner,-.2,dir),palm:new THREE.Vector3(0,-1,0),fist:0}});c.setAnimation('walk');return
  }
  // both palms flat on the end face it is pushing
  const palm=(side:number)=>({at:spot(p.x-dir*side*.13,.5,-p.y-dir*(p.half+.01)),fingers:new THREE.Vector3(0,1,dir*.25),palm:new THREE.Vector3(0,0,dir),fist:0})
  c.pin({leftHand:palm(-1),rightHand:palm(1)});c.setAnimation('run')}
 protected renderGame(dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id],m=this.paddles.get(id)!,c=this.chars.get(id)!;m.position.set(p.x,.32,-p.y);this.push(id,c,p,dt)}this.puck.position.set(this.logic.puck.x,.16,-this.logic.puck.y);this.puck.rotation.y=now*6;this.engine.canvas.dataset.previewHockey=JSON.stringify({players:this.logic.ids.map(id=>this.logic.players[id]),puck:this.logic.puck})}
 protected details() {
  return redBlueLabels(this.logic.teamOf, team => ' ' + this.logic.goals[team] + ' 球')
 }
 protected scores(){return this.logic.scores()}protected teams(){return this.logic.teamOf}protected isOver(){return this.logic.over()||super.isOver()}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'紅隊 '+this.logic.goals.red+' : '+this.logic.goals.blue+' 藍隊｜先'+this.logic.winGoals+'球勝',30)}
}
export default defineGame({gameId:"167-speed-hockey",thumbnail:"🏒",instructions:({winGoals})=>["上下推搖桿移動擋板，不可左右移動。","球每次碰擋板都會加速，利用擋板偏心反彈改變角度。",(winGoals?'先進 '+winGoals+' 球':'先達目標球數')+'，或60秒結束時領先的隊伍獲勝。'],controller:{"type":"joystick"},scoring:{unit:"團隊進球"},create:ctx=>new Game(ctx)})
