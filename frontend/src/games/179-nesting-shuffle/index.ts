import * as THREE from 'three'
import { defineGame,draw,type GameContext } from '@/sdk'
import { box,ball,cylinder } from '@/sdk/expansion-round'
import { BatchStage } from '@/sdk/batch-176-stage'
import { Logic } from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"套娃追蹤王","記住最多層的套娃｜追蹤換位")}
 private dolls:THREE.Group[]=[];private reveals:THREE.Group[]=[]
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration, this.ctx.options?.swapCount);this.arena(15,9,0x986642);box(this.field,13,.22,2.8,0xe7bc83,0,.42,-1.5);for(let i=0;i<5;i++){const g=new THREE.Group();this.field.add(g);const body=ball(g,.64,0x4e83c5,0,.73,0);body.scale.set(.9,1.18,.88);ball(g,.42,0xf0c9a4,0,1.48,0);for(const x of [-.13,.13])ball(g,.035,0x24354b,x,1.53,.38);const top=ball(g,.45,0xd96c68,0,1.64,-.06);top.scale.y=.52;const mark=new THREE.Group();g.add(mark);for(let j=0;j<this.logic.sizes[i];j++)cylinder(mark,.13,.13,0xffda63,(j-(this.logic.sizes[i]-1)/2)*.27,2.05,0);this.reveals.push(mark);this.dolls.push(g)}this.characters(.52);this.camPos.set(0,12,19);this.camLook.set(0,1,0)}
 protected renderGame(dt:number,now:number){const last=this.logic.swaps[this.logic.applied-1];for(let i=0;i<5;i++){const slot=this.logic.order.indexOf(i);let x=(slot-2)*2.4,z=-1.5;if(last&&now-last.at<.38&&(slot===last.a||slot===last.b)){const from=slot===last.a?last.b:last.a,t=Math.max(0,(now-last.at)/.38);x=((from-2)*(1-t)+(slot-2)*t)*2.4;z+=Math.sin(t*Math.PI)*(slot===last.a?.9:-.9)}this.dolls[i].position.set(x,.55,z);this.reveals[i].visible=now<3}for(const [j,id] of this.logic.ids.entries()){const p=this.logic.players[id];const c=this.chars.get(id)!,to=(p.cursor-2)*2.4+(j%4-1.5)*.52,step=dt*9,x=now<=dt?to:c.root.position.x+THREE.MathUtils.clamp(to-c.root.position.x,-step,step),moving=Math.abs(to-x)>.02;this.actor(id,x,.1,1.1+Math.floor(j/4)*.8+(j%2)*.3,now);if(moving&&!p.out){c.setFacing(to>x?Math.PI/2:-Math.PI/2);c.setAnimation('run')}else if(!p.out){c.setFacing(Math.PI);if(c.currentAnim==='run')c.setAnimation('idle')}}this.snapshot(now,{order:this.logic.order,target:this.logic.target})}
 protected details() {
  return Object.fromEntries(Object.entries(this.logic.players).map(([id, p]) => [id, p.answered < 0 ? '沒有作答' : p.score > 0 ? `答對・剩 ${(p.score - 100).toFixed(2)} 秒` : '答錯']))
 }
 protected status(id:string){const p=this.logic.players[id];return this.now<3?'記住最多層套娃':this.now<15?'跟著主畫面的套娃移動':p.answered>=0?'已確認，等待其他人':'選擇位置 '+(p.cursor+1)+'／5 並確認'}
 protected visual(id:string){const p=this.logic.players[id];return {kind:'grid' as const,title:this.now<3?'套娃層數':this.now<15?'請看主畫面換位':'選擇套娃',rows:1,cols:5,cells:this.logic.order.map((d,i)=>({text:this.now<3?'🪆 '+this.logic.sizes[d]:'🪆',selected:this.now>=15&&p.cursor===i,muted:p.answered>=0&&p.answered!==i}))}}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,this.now<3?'記住最多層套娃！':this.now<15?'盯住它，正在換位！':'左右選擇 1～5 並確認',29)}
}
export default defineGame({gameId:"179-nesting-shuffle",thumbnail:"🪆",instructions:["先觀察哪個套娃內部層數最多，再追蹤五個外觀相同的套娃換位","15秒後用左右搖桿選位置並確認；答對且越快得分越高","五個選項供2～8人獨立作答，沒有選項互斥"],controller:{type:'joystick',actionButton:"確認"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
