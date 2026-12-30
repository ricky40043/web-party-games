import * as THREE from 'three'
import { defineGame,draw,type GameContext,type PlayerInput } from '@/sdk'
import { box,ball,cylinder,mesh,mat } from '@/sdk/expansion-round'
import { BatchStage } from '@/sdk/batch-176-stage'
import { Logic } from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"聲波辨識王","記住 A、B、C 的脈衝｜辨認匿名訊號")}
 private lamps:THREE.Mesh[]=[];private rings:THREE.Group[]=[];private lastLit=false;private lastSource=-1
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.rounds);this.arena(17,10,0x505a81);const colors=[0xef875e,0x48b8cf,0xb685ef,0xead27a];for(let i=0;i<4;i++){const x=i===3?0:(i-1)*4.1,z=i===3?.55:-3;const h=i===3?2.4:1.9;const group=new THREE.Group();this.field.add(group);group.position.set(x,0,z);cylinder(group,.77,.4,colors[i],0,.2,0);box(group,1.3,h,1.1,0x34445c,0,h/2+.3,0);const lamp=ball(group,.38,colors[i],0,h+.5,0);this.lamps.push(lamp);const r=new THREE.Group();group.add(r);for(let j=0;j<3;j++){const m=mesh(r,new THREE.TorusGeometry(.55+j*.35,.045,6,30),mat(colors[i]),0,h+.5,0);m.rotation.x=Math.PI/2}this.rings.push(r);for(const y of [.7,1.15])box(group,.82,.1,.12,colors[i],0,y,.58)}
 for(const [i,id] of this.logic.ids.entries())this.character(id,this.field,(i-(this.logic.ids.length-1)/2)*1.55,0,3.5).root.scale.setScalar(.66);this.camPos.set(0,13,23);this.camLook.set(0,1.5,0)}
 protected play(i:PlayerInput){if(i.inputType==='press'&&this.logic.answer(i.playerId,Number(i.inputData?.id),this.now))this.ctx.audio.hit()}
 protected simulate(dt:number,now:number){super.simulate(dt,now);const q=this.logic.pattern(now);if(q.lit&&(!this.lastLit||this.lastSource!==q.source))this.ctx.audio.beep(420,.075,'sine',.15);this.lastLit=q.lit;this.lastSource=q.source}
 protected renderGame(_dt:number,now:number){const q=this.logic.pattern(now);this.lamps.forEach((m,i)=>{const lit=q.source===i&&q.lit;(m.material as THREE.MeshStandardMaterial).emissive.setHex(lit?0xffffff:0x000000);m.scale.setScalar(lit?1.5:1);this.rings[i].visible=lit;this.rings[i].scale.setScalar(1+.06*Math.sin(now*10))});for(const id of this.logic.ids){const p=this.logic.players[id];this.chars.get(id)!.setAnimation(p.answered===this.logic.round?'attack':'idle')}this.snapshot(now,{round:this.logic.round,target:this.logic.targets[this.logic.round],phase:this.logic.phase(now)})}
 protected status(id:string){const phase=this.logic.phase();return this.logic.players[id].answered===this.logic.round?'已作答':phase<3?'記住 A／B／C 的訊號':phase<5?'中央裝置正在發送':phase<9?'選擇相同訊號':'等待下輪'}
 protected visual(id:string){return {kind:'grid' as const,title:this.status(id),rows:1,cols:3,cells:['A','B','C'].map((text,i)=>({text,color:['#ef875e','#48b8cf','#b685ef'][i],selected:this.logic.players[id].answered===this.logic.round&&this.logic.players[id].cursor===i}))}}
 protected extraHud(g:CanvasRenderingContext2D){const phase=this.logic.phase();draw.statusLine(g,'第 '+(this.logic.round+1)+'/'+this.logic.rounds+' 輪｜'+(phase<3?'A / B / C 示範':phase<5?'匿名脈衝':phase<9?'現在作答':'等待下一輪'),27);draw.text(g,'A　　　B　　　C',960,230,42,'#ffffff')}
 
}
export default defineGame({gameId:"187-pulse-match",thumbnail:"🔊",instructions:({rounds})=>["每輪先看三台機器的兩段脈衝，注意長度與間隔。","中央裝置發出其中一種脈衝，訊號播放後選 A／B／C。",(rounds?"共 "+rounds+" 輪，":"")+"答對依速度得 5、3、2、1 分；答錯或未答零分。"],controller:{"type":"multi-button","buttons":[{"id":"0","label":"A","color":"#ef875e"},{"id":"1","label":"B","color":"#48b8cf"},{"id":"2","label":"C","color":"#b685ef"}],"columns":3},scoring:{unit:"分"},create:ctx=>new Game(ctx)})
