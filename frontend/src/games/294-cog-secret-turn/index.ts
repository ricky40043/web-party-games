import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"齒輪密選轉盤","每輪秘密按鍵切換是否旋轉。")}
private cog=new THREE.Group();private rewards:THREE.Group[]=[];
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.rounds);this.arena(14,14,0x778ba2);this.field.add(this.cog);cylinder(this.cog,3.25,.43,0x9fadb8,0,.16,0);for(let j=0;j<16;j++){const a=j*Math.PI/8;box(this.cog,.65,.4,.65,0x9fadb8,Math.sin(a)*3.28,.16,Math.cos(a)*3.28).rotation.y=a}for(let j=0;j<4;j++){const a=(j*2+5)*Math.PI/4,x=Math.sin(a)*2.25,z=Math.cos(a)*2.25;/* 領獎位置固定在各隊那一側，只有獎勵跟著齒輪轉 */cylinder(this.field,.7,.15,j<2?0xd49a8b:0x8db7d1,x,.48,z);const g=new THREE.Group();this.cog.add(g);g.position.set(x,.4,z);for(let k=0;k<5;k++){const m=cylinder(g,.2,.1,0xf1ca71,(k%3-1)*.29,.3+Math.floor(k/3)*.13,0);m.rotation.x=Math.PI/2}ball(g,.37,0x4b5c71,0,.38,0);this.rewards.push(g)}for(const [i,id] of this.logic.ids.entries()){const s=this.logic.teamOf[id],x=s===0?-4.8:4.8,z=(i/2-1.5)*1.4;this.character(id,this.field,x,.06,z).root.scale.setScalar(.8);cylinder(this.field,.38,.25,s===0?0xe39485:0x86badb,x*.82,.15,z)}this.camPos.set(0,20,23);this.camLook.set(0,.3,0)}
protected renderGame(_dt:number,now:number){const t=now%10;const revealing=this.logic.round>0&&t<.8;this.cog.rotation.y=revealing?this.logic.turn*Math.PI/2*Math.min(1,t/.5):0;this.rewards.forEach((g,i)=>{const q=(revealing?this.logic.previousPrizes:this.logic.prizes)[i];g.children.forEach((m,k)=>{if(k>0)m.visible=k===6?q<0:q>0&&k<=q})});for(const id of this.logic.ids)this.chars.get(id)!.setAnimation(now-this.logic.players[id].last<.2?'attack':'idle');this.snapshot(now,{round:this.logic.round,prizes:this.logic.prizes,points:this.logic.points,teamOf:this.logic.teamOf})}
protected status(id:string){return '秘密選擇：'+this.logic.choices[id]+' 次90°｜按鍵切換'}
protected visual(id:string){return {kind:'text' as const,title:'秘密轉盤決策',text:this.status(id),color:'#efc77b'}}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'第 '+Math.min(this.logic.rounds,this.logic.round+1)+'/'+this.logic.rounds+' 輪｜秘密選擇旋轉｜紅 '+this.logic.points[0]+'：'+this.logic.points[1]+' 藍',27)}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"294-cog-secret-turn",thumbnail:"⚙️",instructions:["每輪秘密按鍵切換是否旋轉。","每次選擇讓齒輪旋轉90度，單人隊可選0/1/2次。","轉完後，停在自己隊伍那一側的兩格獎勵歸該隊，炸彈扣1分。"],controller:{"type":"joystick","actionButton":"切換"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
