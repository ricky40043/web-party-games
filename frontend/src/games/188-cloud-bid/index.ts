import * as THREE from 'three'
import { defineGame,draw,type GameContext,type PlayerInput } from '@/sdk'
import { ball,cylinder } from '@/sdk/expansion-round'
import { BatchStage } from '@/sdk/batch-176-stage'
import { Logic } from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"雲島金幣心理戰","秘密選雲島｜同選皆無金幣")}
 private coins:THREE.Mesh[][]=[];private clouds:THREE.Group[]=[];private seats=new Map<string,number>();private positions=[[-5,-2.7],[-2.5,-3.3],[0,-3.6],[2.5,-3.3],[5,-2.7]]
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.rounds);for(const [i,[x,z]] of this.positions.entries()){const cloud=new THREE.Group();cloud.position.set(x,0,z);this.field.add(cloud);for(let j=0;j<5;j++){const m=ball(cloud,.72,0xf0f8ff,Math.cos(j*1.26)*.49,-.12,Math.sin(j*1.26)*.45);m.scale.set(1,.52,1)}cylinder(cloud,.9,.2,[0xe39c72,0x63b8d8,0xf5d373,0xa6b1ef,0x6fc7b0][i],0,.12,0);const stack:THREE.Mesh[]=[];for(let j=0;j<10;j++)stack.push(cylinder(cloud,.22,.1,0xffcd42,(j%3-1)*.34,.26+Math.floor(j/3)*.11,(Math.floor(j/3)%2)*.28));this.coins.push(stack);this.clouds.push(cloud)}
 for(const [i,id] of this.logic.ids.entries()){const x=(i-(this.logic.ids.length-1)/2)*1.7;this.seats.set(id,x);cylinder(this.field,.68,.2,0x92b7e9,x,.1,3.3);this.character(id,this.field,x,.25,3.3).root.scale.setScalar(.72)}this.camPos.set(0,15,23);this.camLook.set(0,.8,0)}
 protected play(i:PlayerInput){if(i.inputType==='press'&&this.logic.choose(i.playerId,Number(i.inputData?.id),this.now))this.ctx.audio.hit()}
 protected renderGame(_dt:number,now:number){const t=now-this.logic.round*8;for(let i=0;i<5;i++){const crowd=Object.values(this.logic.choices).filter(v=>v===i).length;this.clouds[i].position.y=.05*Math.sin(now*2+i);this.coins[i].forEach((m,j)=>{m.visible=j<this.logic.rewards[this.logic.round][i]&&!(this.logic.settled&&crowd===1);m.rotation.y=now*2})}for(const id of this.logic.ids){const c=this.chars.get(id)!,x=this.seats.get(id)!,choice=this.logic.choices[id],revealed=this.logic.settled&&choice!==undefined;const f=revealed?Math.min(1,(t-5)/.8):0;const to=revealed?this.positions[choice]:[x,3.3];const crowd=revealed?this.logic.ids.filter(i=>this.logic.choices[i]===choice):[];const off=crowd.length>1?(crowd.indexOf(id)-(crowd.length-1)/2)*.42:0;c.root.position.set(x+(to[0]+off-x)*f,.25+Math.sin(Math.PI*f)*1.5,3.3+(to[1]-3.3)*f);c.setAnimation(f>0&&f<1?'jump':revealed&&crowd.length>1?'hit':revealed?'attack':'idle')}this.snapshot(now,{round:this.logic.round,rewards:this.logic.rewards[this.logic.round],settled:this.logic.settled,choices:this.logic.settled?this.logic.choices:{}})}
 protected status(id:string){return this.logic.settled?'本輪結算':this.logic.choices[id]!==undefined?'選擇已鎖定':'秘密選擇雲島'}
 protected visual(id:string){return {kind:'grid' as const,title:'選雲島｜同選皆無',rows:1,cols:5,cells:this.logic.rewards[this.logic.round].map((v,i)=>({text:String(i+1),detail:v+' 幣',selected:this.logic.choices[id]===i,color:'#68a9da'}))}}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'第 '+(this.logic.round+1)+'/'+this.logic.rounds+' 輪｜'+(this.logic.settled?'公開選擇與結算':'秘密選擇中')+'｜'+this.logic.rewards[this.logic.round].map((v,i)=>(i+1)+'號 '+v+'幣').join('　'),960,126,24,'#fef08a')}
 
}
export default defineGame({gameId:"188-cloud-bid",thumbnail:"☁️",instructions:["每輪有五座不同金幣量的雲島，在五秒內秘密選一座。","只有你選的雲島才能取得金幣；多人同選全部落空。","所有輪次結束後累計金幣最多獲勝。"],controller:{"type":"multi-button","buttons":[{"id":"0","label":"1"},{"id":"1","label":"2"},{"id":"2","label":"3"},{"id":"3","label":"4"},{"id":"4","label":"5"}],"columns":3},scoring:{unit:"分"},create:ctx=>new Game(ctx)})
