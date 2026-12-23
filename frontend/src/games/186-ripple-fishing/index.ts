import * as THREE from 'three'
import { defineGame,draw,type GameContext } from '@/sdk'
import { box,ball,cylinder,mesh,mat } from '@/sdk/expansion-round'
import { BatchStage } from '@/sdk/batch-176-stage'
import { Logic } from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"深海探波釣魚","找最強漣漪｜每人僅一次拉竿")}
 private ripples:THREE.Group[]=[];private caught:THREE.Group[]=[]
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.fishPerPlayer);this.arena(14,14,0x218cad);for(const x of [-7,7]){box(this.field,.55,.3,14,0xd7ad77,x,.02,0);for(let j=0;j<7;j++)cylinder(this.field,.12,.8,0x9d754f,x,.35,j*2-6)}
 for(const q of this.logic.fish){const g=new THREE.Group();g.position.set(q.x,.08,q.z);this.field.add(g);for(let j=0;j<3;j++){const r=mesh(g,new THREE.TorusGeometry(.25+j*.22,.022,6,28),mat(0xc7f4ff));r.rotation.x=Math.PI/2;r.position.y=j*.008}this.ripples.push(g)}
 this.characters(.68);for(const id of this.logic.ids){const c=this.chars.get(id)!;cylinder(c.root,.46,.15,0xe3bf82,0,-.02,0);const rod=box(c.root,.055,1.2,.055,0x77543a,.34,.65,.2);rod.rotation.x=.9;c.hold(rod,{aimed:true,grip:new THREE.Vector3(0,-.5,0)});const f=new THREE.Group();this.field.add(f);const body=ball(f,.5,0x54c9b4);body.scale.set(1.5,.48,.6);const tail=box(f,.22,.44,.14,0xf6b956,-.7,0,0);tail.rotation.z=.65;ball(f,.065,0x1c344d,.48,.13,.22);f.visible=false;this.caught.push(f)}this.camPos.set(0,20,21);this.camLook.set(0,.3,0)}
 protected renderGame(_dt:number,now:number){this.logic.fish.forEach((q,i)=>{const g=this.ripples[i];g.visible=!q.caught;g.scale.setScalar(1+.12*Math.sin(now*5+i))});for(const [i,id] of this.logic.ids.entries()){const p=this.logic.players[id];this.actor(id,p.x,.16+.04*Math.sin(now*3+i),p.z,now);const f=this.caught[i];if(this.started&&p.finish&&!f.visible){this.particles.spawnSparks(p.x,.25,p.z,0xa5edff,14);this.particles.spawnConfetti(p.x,1.5,p.z,8)}f.visible=!!p.finish;f.position.set(p.x,1.65+p.score/420,p.z);f.scale.setScalar(.45+p.score/140);f.rotation.y=now*1.4;if(p.finish)this.chars.get(id)!.setAnimation('idle')}this.snapshot(now,{fish:this.logic.fish})}
 protected status(id:string){const p=this.logic.players[id];return p.finish?'已捕獲 '+p.score+' cm｜等待結算':'探測 '+this.logic.signal(id)+'%｜只能釣一次'}
 protected visual(id:string){const p=this.logic.players[id],n=this.logic.signal(id);return {kind:'text' as const,title:'水面探測',text:p.finish?'魚長 '+p.score+' cm':n+'% '+(n>75?'強烈漣漪！':n?'繼續比較':'尋找漣漪'),color:n>75?'#fbbf24':'#38bdf8'}}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'比較訊號，再決定唯一一次拉竿',960,126,27,'#fef08a')}
 
}
export default defineGame({gameId:"186-ripple-fishing",thumbnail:"🎣",instructions:["在海面移動，靠近漣漪查看探測訊號。","訊號越強魚越長，按拉竿捕獲後不能再釣。","已捕獲的魚不可搶取；時間內釣到最長魚的人勝。"],controller:{"type":"joystick","actionButton":"拉竿"},scoring:{unit:"cm"},create:ctx=>new Game(ctx)})
