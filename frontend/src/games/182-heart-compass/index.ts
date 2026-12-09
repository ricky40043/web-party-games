import * as THREE from 'three'
import { defineGame,draw,type GameContext } from '@/sdk'
import { box,ball } from '@/sdk/expansion-round'
import { BatchStage, heart, star } from '@/sdk/batch-176-stage'
import { Logic } from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"愛心方向反應賽","找出四方向的愛心；推搖桿選方向，再按確認")}
 private symbols:{love:THREE.Mesh;decoy:THREE.Mesh}[]=[]
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.rounds);this.arena(14,11,0x7566aa);for(const [i,[x,y]] of [[0,5.1],[3.1,3.05],[0,1.25],[-3.1,3.05]].entries()){box(this.field,2.5,1.65,.22,0x26395b,x,y,-3.1);const love=heart(this.field,.65,0xf46b8c,x,y,-2.91);const decoy=i%2?star(this.field,.62,0x9ddcf0,x,y,-2.91):ball(this.field,.51,0xf6ce65,x,y,-2.75);this.symbols.push({love,decoy})}for(const [i,id] of this.logic.ids.entries())this.character(id,this.field,(i%4-1.5)*2.2,0,1+Math.floor(i/4)*2).root.scale.setScalar(.7);this.camPos.set(0,11,20);this.camLook.set(0,2.2,0)}
 private open(now:number){const phase=now-this.logic.round*3.5;return phase>=.6&&phase<3}
 protected renderGame(_dt:number,now:number){for(const [i,s] of this.symbols.entries()){s.love.visible=this.open(now)&&i===this.logic.target;s.decoy.visible=this.open(now)&&i!==this.logic.target}for(const id of this.logic.ids){const p=this.logic.players[id],c=this.chars.get(id)!;c.setFacing(p.cursor*Math.PI/2);c.setAnimation(p.answered===this.logic.round?'attack':'idle')}this.snapshot(now,{round:this.logic.round,target:this.logic.target,open:this.open(now)})}
 protected status(id:string){return this.logic.players[id].answered===this.logic.round?'已作答':'第 '+(this.logic.round+1)+'/'+this.logic.rounds+' 輪｜找到愛心'}
 protected visual(id:string){const p=this.logic.players[id];return {kind:'grid' as const,title:'四方向找愛心',rows:3,cols:3,cells:[-1,0,-1,3,-1,1,-1,2,-1].map(i=>({text:i<0?'':!this.open(this.now)?'？':i===this.logic.target?'♥':i%2?'★':'●',selected:i>=0&&i===p.cursor,muted:i<0}))}}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'第 '+(this.logic.round+1)+'/'+this.logic.rounds+' 輪　｜　'+(this.open(this.now)?'選擇愛心方向！':'準備'),960,126,28,'#fef08a')}
}
export default defineGame({gameId:"182-heart-compass",thumbnail:"💗",instructions:["找出四方向的愛心；推搖桿選方向，再按確認","依正確答題速度得5、3、2、1分；答錯或逾時零分","2～8人獨立作答；主畫面和手機同時顯示圖案"],controller:{type:'joystick',actionButton:"確認方向"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
