import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder} from '@/sdk/expansion-round'
import {Logic} from './logic'
class Game extends ExpansionRound{
 private logic!:Logic;private blocks:THREE.Mesh[]=[];private prize!:THREE.Group
 constructor(ctx:GameContext){super(ctx,'巨化方塊追逐戰','敲擊方塊｜巨大化直線衝撞｜閃躲')}
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.powerSeconds);box(this.field,14,.5,14,0x5aaab4,0,-.3,0);for(let i=-6;i<=6;i+=2){box(this.field,.045,.03,14,0xaddce3,i,.015,0);box(this.field,14,.03,.045,0xaddce3,0,.015,i)}for(const x of [-7,7]){box(this.field,.35,1.1,14,0x8a6843,x,.4,0);for(let z=-6;z<=6;z+=2)ball(this.field,.25,0xfbbf24,x,1.15,z)}for(const z of [-7,7])box(this.field,14,1.1,.35,0x8a6843,0,.4,z);this.blocks=this.logic.blocks.map(b=>box(this.field,1.05,1.05,1.05,0xe7ae45,b.x,1.1,-b.y));this.prize=new THREE.Group();this.field.add(this.prize);cylinder(this.prize,.23,.48,0xffe6bc,0,.24,0);const cap=ball(this.prize,.54,0x8edc64,0,.67,0);cap.scale.y=.55;for(const id of this.logic.ids)this.character(id);this.camPos.set(0,20,22);this.camLook.set(0,.4,0)}
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.axis(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y));if(i.inputType==='press'&&this.logic.press(i.playerId,this.now)){this.ctx.audio.hit();const p=this.logic.players[i.playerId];this.spark(i.playerId,p.x,.8,-p.y,0xffbf6d,6)}}
 protected simulate(dt:number,now:number){const old=this.logic.giant;this.logic.step(dt,now);const giant=this.logic.giant;if(giant&&giant!==old){const p=this.logic.players[giant];if(p){this.particles.spawnConfetti(p.x,2,-p.y,20);this.particles.spawnSparks(p.x,1,-p.y,0xffd36b,12)}}}
 protected disconnect(id:string){this.logic.axis(id,0,0)}
 protected renderGame(_dt:number,now:number){this.blocks.forEach((m,i)=>{m.visible=!this.logic.blocks[i].broken;m.rotation.y=Math.sin(now*2+i)*.08});this.prize.visible=!!this.logic.power;if(this.logic.power){this.prize.position.set(this.logic.power.x,.15,-this.logic.power.y);this.prize.rotation.y=now*3}for(const id of this.logic.ids){const p=this.logic.players[id],c=this.chars.get(id)!;c.root.visible=!p.out;c.root.position.set(p.x,0,-p.y);c.root.scale.setScalar(this.logic.giant===id?2.25:1);const moving=Math.hypot(p.dx,p.dy)>.15;c.setAnimation(now-p.last<.22?'attack':moving?'run':'idle');if(moving)c.setFacing(Math.atan2(p.dx,-p.dy))}this.engine.canvas.dataset.previewMush=JSON.stringify({players:this.logic.ids.map(id=>({...this.logic.players[id],id})),blocks:this.logic.blocks,power:this.logic.power,giant:this.logic.giant,now})}
 protected isOver(){return this.logic.over()||super.isOver()}
 protected details(){return Object.fromEntries(this.logic.ids.map(id=>[id,this.logic.players[id].out?'已淘汰':'存活到最後']))}
 protected scores(){return this.logic.scores()}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,this.logic.giant?'巨大化 '+Math.max(0,this.logic.until-this.now).toFixed(1)+' 秒':'尋找強化道具')}
}
export default defineGame({gameId:"166-mushroom-mayhem",thumbnail:"🍄",instructions:({powerSeconds})=>["移動到方塊旁按敲擊，九個方塊只有一個含強化道具。","拾取強化道具巨大化"+(powerSeconds?" "+powerSeconds+" 秒":"")+"，推搖桿決定直線衝撞方向，直到碰牆停下；被巨人撞到淘汰。","巨化結束方塊重新生成，60秒最後存活者獲勝。"],controller:{"type":"joystick","actionButton":"敲擊"},scoring:{unit:"存活"},create:ctx=>new Game(ctx)})
