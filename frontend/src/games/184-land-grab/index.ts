import * as THREE from 'three'
import { defineGame,draw,type GameContext } from '@/sdk'
import { box,ball } from '@/sdk/expansion-round'
import { BatchStage } from '@/sdk/batch-176-stage'
import { Logic } from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"地塊大小搶先選","每輪10秒，觀察不同大小的地塊，移動到")}
 private tiles:THREE.Mesh[]=[];private flags:THREE.Group[]=[];private palette=[0xc1cfe4,0xe1c6a6,0xaad3bf,0xd5b5d9,0xbddc94,0xf3b8b5,0x99cce6,0xe9d58e]
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.rounds);this.arena(14,10,0x855c43);box(this.field,12.35,.1,8.35,0x293e36,0,.04,0);for(let i=0;i<this.logic.ids.length;i++){this.tiles.push(box(this.field,1,.16,1,this.palette[i],0,.13,0));const g=new THREE.Group();this.field.add(g);box(g,.065,1.05,.065,0x536779,0,.65,0);box(g,.52,.34,.06,0xffffff,.25,1.05,0);this.flags.push(g)}for(const x of [-7,7])for(const z of [-4,4]){box(this.field,.26,1.25,.26,0x866240,x,.55,z);ball(this.field,.68,0x78b083,x,1.4,z)}this.characters(.6);this.camPos.set(0,21,17);this.camLook.set(0,.2,0)}
 private claimFx=new Map<number,string>()
 protected renderGame(_dt:number,now:number){this.logic.rects.forEach((q,i)=>{const m=this.tiles[i],id=this.logic.claims[i],flag=this.flags[i];m.position.set(q.x+q.w/2,.12,q.z+q.h/2);m.scale.set(q.w-.07,1,q.h-.07);const col=id?this.ctx.player(id)?.hex??'#ffffff':this.palette[i];(m.material as THREE.MeshStandardMaterial).color.set(col);flag.visible=!!id;flag.position.set(m.position.x,.2,m.position.z);const key=this.logic.round+':'+id;if(this.started&&id&&this.claimFx.get(i)!==key){this.claimFx.set(i,key);this.particles.spawnConfetti(m.position.x,.8,m.position.z,10)}const f=flag.children[1] as THREE.Mesh;(f.material as THREE.MeshStandardMaterial).color.set(col)});for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,.22,p.z,now)}this.snapshot(now,{rects:this.logic.rects,areas:this.logic.areas,claims:this.logic.claims,round:this.logic.round})}
 protected status(id:string){return this.logic.players[id].answered===this.logic.round?'已佔領，等待下輪':'第 '+(this.logic.round+1)+'/'+this.logic.rounds+' 輪｜搶大地塊'}
 protected visual(id:string){const p=this.logic.players[id];return {kind:'figures' as const,title:'地塊示意｜白點是你',figures:[{label:'本輪地塊',parts:[...this.logic.rects.map((q,i)=>({kind:'rect' as const,x:(q.x+6),y:(q.z+4)+2,w:q.w-.06,h:q.h-.06,color:this.logic.claims[i]?this.ctx.player(this.logic.claims[i]!)?.hex??'#888888':'#'+this.palette[i].toString(16)})),{kind:'circle' as const,cx:p.x+6,cy:p.z+6,r:.24,color:'#ffffff'}]}]}}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'第 '+(this.logic.round+1)+'/'+this.logic.rounds+' 輪　｜　先佔領最大地塊！',960,126,28,'#fef08a')}
}
export default defineGame({gameId:"184-land-grab",thumbnail:"🧩",instructions:["每輪10秒，觀察不同大小的地塊，移動到想要的地塊按佔領","已被佔領的地塊不能再選；每人每輪限一次，依面積排名計分","2～8人每輪生成相同人數的地塊，先選者獨占"],controller:{type:'joystick',actionButton:"佔領"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
