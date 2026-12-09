import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,mesh,mat} from '@/sdk/expansion-round'
import {FishLogic,OBSTACLES,FINISH} from './logic'
const SCALE=.27
class Game extends ExpansionRound{
 private logic!:FishLogic;private fish!:THREE.Group;private rigs=new Map<string,THREE.Group>();private finishAt:number|null=null
 constructor(ctx:GameContext){super(ctx,'巨魚追逐逃生賽','連打游泳｜接近水雷時潛水')}
 protected setup(){this.logic=new FishLogic(this.ctx.players.map(p=>p.id),this.ctx.duration,this.ctx.options?.finish ?? FINISH);const n=this.ctx.players.length,w=n*2.25
 box(this.field,w+1,.45,(this.logic.finish+18)*SCALE,0x167da9,0,-.5,-(this.logic.finish-18)*SCALE/2)
 for(const [i,p] of this.ctx.players.entries()){const x=(i-(n-1)/2)*2.25
 box(this.field,2.12,.03,(this.logic.finish+17)*SCALE,0x279eb8,x,-.2,-(this.logic.finish-17)*SCALE/2)
 for(let j=0;j<16;j++)box(this.field,.08,.07,.75,0xe2f8ff,x+1.1,-.13,3-j*2)
 for(const d of OBSTACLES){const y=-d*SCALE;ball(this.field,.39,0x343d4d,x,.12,y);for(let j=0;j<6;j++){const a=j*Math.PI/3;const spike=mesh(this.field,new THREE.ConeGeometry(.095,.24,5),mat(0xffc95e),x+Math.sin(a)*.42,.16,y+Math.cos(a)*.42);spike.rotation.set(Math.PI/2,0,-a)}ball(this.field,.095,0xfb7185,x,.47,y)}
 const rig=new THREE.Group();rig.position.x=x;this.field.add(rig);const c=this.character(p.id,rig);c.root.scale.setScalar(.73);c.setFacing(Math.PI);this.rigs.set(p.id,rig)
 }
 box(this.field,w+1,.12,.6,0xfef3c7,0,-.09,-this.logic.finish*SCALE);for(let i=0;i<n*2;i++)box(this.field,.85,.12,.6,i%2?0x334155:0xf8fafc,(i-(n*2-1)/2)*1.125,-.06,-this.logic.finish*SCALE)
 this.fish=new THREE.Group();this.field.add(this.fish);const body=ball(this.fish,1,0xf97316);body.scale.set(w*.49,.7,1.45);const fin=mesh(this.fish,new THREE.ConeGeometry(.65,1.7,5),mat(0xc2410c),0,.68,.1);fin.rotation.z=.1;const tail=mesh(this.fish,new THREE.ConeGeometry(1,1.4,3),mat(0xef7135),0,0,1.55);tail.rotation.x=Math.PI/2;for(const x of [-1,1]){ball(this.fish,.24,0xffffff,x*Math.min(w*.29,2.3),.33,-.72);ball(this.fish,.11,0x17212f,x*Math.min(w*.29,2.3),.32,-.91)}
 this.camPos.set(0,Math.max(35,w*2),18);this.camLook.set(0,0,-12)}
 protected play(i:PlayerInput){if(i.inputType!=='press'||this.finishAt!==null)return;const id=i.inputData?.id;if(id==='swim'&&this.logic.stroke(i.playerId,this.now))this.ctx.audio.tick();if(id==='dive'&&this.logic.dive(i.playerId,this.now))this.ctx.audio.whoosh()}
 protected simulate(dt:number,now:number){if(this.finishAt!==null)return;const e=this.logic.step(dt,now);for(const id of e.hits){const p=this.logic.players[id];this.ctx.audio.fail();this.spark(id,this.rigs.get(id)!.position.x,.1,-p.pos*SCALE,0xffffff,9);this.prompt(id,'撞到水雷！減速')}for(const id of e.caught){this.ctx.audio.fail();this.prompt(id,'被巨魚追上！',undefined,true)}for(const id of e.finished){this.ctx.audio.success();this.prompt(id,'逃生成功！',undefined,true)}if(this.logic.over(now)){this.finishAt=now;this.ctx.sendToPlayers({locked:true,prompt:'比賽結束'})}}
 protected renderGame(_dt:number,now:number){this.fish.position.set(0,.2+Math.sin(now*4)*.12,-this.logic.fish*SCALE);this.fish.rotation.y=Math.sin(now*3)*.055
 for(const [id,r] of this.rigs){const p=this.logic.players[id],c=this.chars.get(id)!;r.position.z=-p.pos*SCALE;r.position.y=p.outAt!==null?Math.max(-1.5,-(now-p.outAt)*3):now<p.diveUntil?-.85:.04+Math.sin(now*8)*.07;r.visible=p.outAt===null||now-p.outAt<.9;c.setAnimation(p.outAt!==null?'lose':p.finishAt!==null?'victory':now<p.stunUntil?'hit':p.speed>.4?'run':'idle')}
 this.engine.canvas.dataset.previewFish=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),obstacles:OBSTACLES,now})}
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>{const s=this.logic.players[p.id];return [p.id,s.finishAt!==null?'逃出！':s.outAt!==null?'被追上':s.pos.toFixed(1)+' m']}))}
 protected isOver(){return this.finishAt!==null&&this.now-this.finishAt>=1.15}
 protected reconnect(id:string){const p=this.logic.players[id];this.prompt(id,'連打游泳，閃避水雷',p.pos.toFixed(0)+' m',p.outAt!==null||this.finishAt!==null)}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'巨魚追擊｜距離終點 '+this.logic.finish+' m',960,126,29,'#fef08a')}
}
export default defineGame({gameId:'139-fish-escape',thumbnail:'🐟',instructions:['快速連按游泳鍵增加速度，巨魚從後方持續追趕。','靠近水雷時按潛水，潛水期間無法划水；碰撞會暈眩減速。','先達終點獲勝；45秒內無人到達終點則平手。'],controller:{type:'multi-button',buttons:[{id:'swim',label:'游泳！',color:'#0284c7'},{id:'dive',label:'潛水',color:'#0f766e'}]},scoring:{unit:'逃生分'},create:ctx=>new Game(ctx)})
