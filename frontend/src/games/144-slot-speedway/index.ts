import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,cylinder,ball} from '@/sdk/expansion-round'
import {SpeedwayLogic,LAP,SAFE} from './logic'
// Each visible lane has a different radius but an identical logical distance and curve sector.
function pose(distance:number,lane:number){const t=distance/LAP*Math.PI*2,a=8.6+lane*.65,b=4.9+lane*.65;return {x:a*Math.sin(t),z:b*Math.cos(t),angle:Math.atan2(a*Math.cos(t),-b*Math.sin(t))}}
class Game extends ExpansionRound{
 private logic!:SpeedwayLogic;private cars=new Map<string,{g:THREE.Group;lane:number}>();private finishAt:number|null=null
 constructor(ctx:GameContext){super(ctx,'軌道飛車四圈賽','搖桿控制油門｜橙色彎道減速')}
 protected setup(){this.logic=new SpeedwayLogic(this.ctx.players.map(p=>p.id),this.ctx.duration,this.ctx.options?.laps);const n=this.ctx.players.length
 box(this.field,31,.45,24,0x34584c,0,-.26,0)
 for(const [i,p] of this.ctx.players.entries()){const lane=i-(n-1)/2;for(let j=0;j<100;j++){const d=j*LAP/100,pos=pose(d,lane),f=j/100,curve=f>=.19&&f<.31||f>=.69&&f<.81;const track=box(this.field,.58,.07,.77,curve?0xc57837:0x334155,pos.x,.025,pos.z);track.rotation.y=pos.angle}
 const start=pose(0,lane);box(this.field,.62,.1,.32,p.hex,start.x,.07,start.z)
 const g=new THREE.Group();this.field.add(g);box(g,.52,.26,.97,p.hex,0,.26,0);box(g,.44,.23,.45,0xdbeafe,0,.46,-.02);for(const x of [-.3,.3])for(const z of [-.32,.32]){const w=cylinder(g,.18,.12,0x111827,x,.18,z);w.rotation.z=Math.PI/2}for(const x of [-.16,.16])ball(g,.07,0xffe8a6,x,.28,.49)
 const c=this.character(p.id,g,0,.45,-.18);c.root.scale.setScalar(.34);c.setFacing(0);this.cars.set(p.id,{g,lane})}
 for(let i=0;i<9;i++){const x=(i-4)*2.8;box(this.field,2,.45,1.8,0x516a81,x,.2,-10.4);box(this.field,1.8,.14,1.5,0xe0e7ef,x,.5,-10.4)}
 this.camPos.set(0,28,28);this.camLook.set(0,.25,0)}
 protected play(i:PlayerInput){if(i.inputType==='axis'&&this.finishAt===null)this.logic.set(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y))}
 protected simulate(dt:number,now:number){if(this.finishAt!==null)return;const e=this.logic.step(dt,now);for(const id of e.skids){const p=this.logic.players[id],r=this.cars.get(id)!,q=pose(p.distance,r.lane);this.spark(id,q.x,.4,q.z,0xfbbf24,12);this.ctx.audio.fail();this.prompt(id,'彎道超速！打滑')}for(const id of e.outs){this.ctx.audio.fail();this.prompt(id,'被套圈淘汰',undefined,true)}for(const id of e.finished){this.ctx.audio.success();this.prompt(id,'完成四圈！',undefined,true)}if(this.logic.over(now)){this.finishAt=now;this.ctx.sendToPlayers({locked:true,prompt:'比賽結束'})}}
 protected renderGame(_dt:number,now:number){for(const [id,r] of this.cars){const p=this.logic.players[id],q=pose(p.distance,r.lane),skid=now<p.skidUntil;r.g.position.set(q.x,.05,q.z);r.g.rotation.y=q.angle+(skid?Math.sin(now*24)*.95:0);r.g.visible=p.outAt===null||now-p.outAt<.75;this.chars.get(id)!.setAnimation(p.outAt!==null?'lose':skid?'hit':'idle')}
 this.engine.canvas.dataset.previewSpeedway=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),now})}
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>{const r=this.logic.players[p.id];return [p.id,r.finishAt!==null?'完成四圈':r.outAt!==null?'套圈淘汰':(r.distance/LAP).toFixed(2)+' 圈']}))}
 protected isOver(){return this.finishAt!==null&&this.now-this.finishAt>=1}
 protected disconnect(id:string){this.logic.clear(id)}
 protected reconnect(id:string){this.prompt(id,'彎道減速',undefined,this.logic.players[id].outAt!==null||this.finishAt!==null)}
 protected extraHud(g:CanvasRenderingContext2D){const lap=Math.max(0,...Object.values(this.logic.players).map(p=>p.distance/LAP));draw.text(g,'領先 '+Math.min(this.logic.laps,lap).toFixed(2)+' / '+this.logic.laps+' 圈｜彎道安全速度 '+SAFE,960,126,29,'#fef08a')}
}
export default defineGame({gameId:'144-slot-speedway',thumbnail:'🏎️',instructions:['搖桿推得越遠油門越大，放開就減速，不需控制轉向。','橙色區域是彎道，進彎前降低油門避免打滑；落後整圈會淘汰。','率先完成四圈獲勝，60秒無人完賽則平手。'],controller:{type:'joystick'},scoring:{unit:'競速分'},create:ctx=>new Game(ctx)})
