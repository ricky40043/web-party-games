import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,ball,mesh,mat,cylinder} from '@/sdk/expansion-round'
import {TrapLogic,CAGE,ROUND,WINDOW} from './logic'
class Game extends ExpansionRound{
 private logic!:TrapLogic;private cages=new Map<string,THREE.Group>();private critters:THREE.Group[]=[];private prevRound=0
 constructor(ctx:GameContext){super(ctx,'一鍵落籠搶捕賽','抓準動物聚集時機｜每輪只能落籠一次')}
 protected setup(){this.logic=new TrapLogic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.options?.rounds);const r=this.logic.radius;mesh(this.field,new THREE.CylinderGeometry(r,r,.35,64),mat(0x9fbd76),0,-.18,0)
 for(const p of this.ctx.players){const t=this.logic.traps[p.id],g=new THREE.Group();g.position.set(t.x,4,t.y);this.field.add(g);const top=mesh(g,new THREE.TorusGeometry(CAGE,.09,8,36),mat(p.hex),0,1.9,0);top.rotation.x=Math.PI/2;const bottom=mesh(g,new THREE.TorusGeometry(CAGE,.075,8,36),mat(p.hex));bottom.rotation.x=Math.PI/2;for(let i=0;i<16;i++){const a=i*Math.PI/8;cylinder(g,.045,1.9,p.hex,Math.cos(a)*CAGE,.95,Math.sin(a)*CAGE)}cylinder(g,.07,2,0x6b7280,0,2.9,0);this.cages.set(p.id,g)
 const mark=mesh(this.field,new THREE.RingGeometry(CAGE-.06,CAGE+.04,40),mat(p.hex),t.x,.04,t.y);mark.rotation.x=-Math.PI/2
 const a=Math.atan2(t.x,t.y),x=Math.sin(a)*(r+1),z=Math.cos(a)*(r+1);cylinder(this.field,.82,.55,p.hex,x,.13,z);const c=this.character(p.id,this.field,x,.42,z);c.root.scale.setScalar(.8);c.setFacing(a+Math.PI)}
 for(let i=0;i<this.logic.critters.length;i++){const g=new THREE.Group();this.field.add(g);ball(g,.32,0xe6d6bc,0,.28,0);ball(g,.23,0xd4c3a9,0,.48,.22);for(const x of [-.12,.12]){const ear=ball(g,.1,0xf6e5cc,x,.71,.2);ear.scale.y=1.65;ball(g,.04,0x111827,x,.53,.42)}ball(g,.12,0xffffff,0,.28,-.31);this.critters.push(g)}
 this.camPos.set(0,r*2.7+5,r*2.55+5);this.camLook.set(0,.5,0)}
 private notify(id:string){const t=this.logic.traps[id];this.ctx.audio.hit();this.spark(id,t.x,.3,t.y,0xffd24a,10);this.prompt(id,'本輪 '+t.last+' 分',String(t.score),true)}
 protected begin(){this.ctx.sendToPlayers({prompt:'看準時機落籠',locked:false})}
 protected play(i:PlayerInput){if(i.inputType==='press'&&this.logic.drop(i.playerId,this.now))this.notify(i.playerId)}
 protected simulate(dt:number,now:number){const drops=this.logic.step(dt,now);for(const id of drops)this.notify(id);if(this.logic.round!==this.prevRound){this.prevRound=this.logic.round;if(!this.logic.over)this.ctx.sendToPlayers({prompt:'新一輪：看準時機！',locked:false})}}
 protected renderGame(dt:number,now:number){for(const [id,g] of this.cages){const t=this.logic.traps[id],target=t.droppedAt===null?3.7:.04;g.position.y=THREE.MathUtils.lerp(g.position.y,target,Math.min(1,dt*17));this.chars.get(id)!.setAnimation(t.droppedAt!==null&&now-t.droppedAt<.4?'attack':'idle')}
 this.critters.forEach((g,i)=>{const c=this.logic.critters[i];g.visible=!!c;if(c){g.position.set(c.x,.035+(c.captured===null?.045*Math.abs(Math.sin(now*14+i)):0),c.y);g.rotation.y=Math.atan2(c.dx,c.dy);for(const j of [0,1]){const m=g.children[j] as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;m.material.color.setHex(c.value===3?0xfbbf24:0xe5d8c4)}}})
 this.engine.canvas.dataset.previewTraps=JSON.stringify({traps:this.ctx.players.map(p=>this.logic.traps[p.id]),critters:this.logic.critters,round:this.logic.round,now})}
 protected scores(){return this.logic.scores()}
 protected isOver(){return this.logic.over||super.isOver()}
 protected reconnect(id:string){const t=this.logic.traps[id];this.prompt(id,t.droppedAt===null?'看準時機落籠':'已落籠',String(t.score),t.droppedAt!==null)}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'第 '+Math.min(this.logic.rounds,this.logic.round+1)+' / '+this.logic.rounds+' 輪｜'+(this.now%ROUND<WINDOW?'金色 3 分':'結算'),960,126,29,'#fef08a')}
}
export default defineGame({gameId:'143-critter-traps',thumbnail:'🪤',instructions:['每人一個固定捕捉區，觀察小動物移動。','按一次放下籠子，普通1分、金色3分，逾時自動落籠。','完成所有輪次後，總分最高者獲勝。'],controller:{type:'single-button',label:'落籠！'},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
