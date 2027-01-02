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
 const s=1+Math.max(0,n-4)*.035
 box(this.field,21.6*s,.45,13.8*s,0x34584c,0,-.26,0)
 this.infield()
 for(const [i,p] of this.ctx.players.entries()){const lane=i-(n-1)/2;for(let j=0;j<100;j++){const d=j*LAP/100,pos=pose(d,lane),f=j/100,curve=f>=.19&&f<.31||f>=.69&&f<.81;const track=box(this.field,.58,.07,.77,curve?0xc57837:0x334155,pos.x,.025,pos.z);track.rotation.y=pos.angle}
 const start=pose(0,lane);box(this.field,.62,.1,.32,p.hex,start.x,.07,start.z)
 const g=new THREE.Group();this.field.add(g);box(g,.52,.26,.97,p.hex,0,.26,0);box(g,.44,.23,.45,0xdbeafe,0,.46,-.02);for(const x of [-.3,.3])for(const z of [-.32,.32]){const w=cylinder(g,.18,.12,0x111827,x,.18,z);w.rotation.z=Math.PI/2}for(const x of [-.16,.16])ball(g,.07,0xffe8a6,x,.28,.49)
 const c=this.character(p.id,g,0,.45,-.18);c.root.scale.setScalar(.34);c.setFacing(0);this.cars.set(p.id,{g,lane})}
 for(let i=0;i<9;i++){const x=(i-4)*2.8;for(let k=0;k<2;k++){box(this.field,2.5,.5+k*.5,1.1,0x516a81,x,.25+k*.25,-7.9*s-k*1.1);box(this.field,2.3,.14,.9,k?0xfacc15:0xe0e7ef,x,.56+k*.5,-7.9*s-k*1.1)}}
 this.camPos.set(0,28,28);this.camLook.set(0,.25,0)}
 /** Pit garage, tyre stacks and trees fill the middle of the oval; all of it stays inside the inner lane. */
 private infield(){
  const g=this.field
  box(g,5.2,.08,2.6,0x475569,0,.01,-.2)
  box(g,4.4,1.2,1.1,0xe2e8f0,0,.6,-1.1);box(g,4.8,.16,1.7,0xdc2626,0,1.28,-.95)
  for(const [i,c] of [0x38bdf8,0xfacc15,0x4ade80].entries())box(g,1.1,.85,.06,c,(i-1)*1.4,.45,-.52)
  for(const x of [-4.4,4.4])for(const [dx,dz] of [[0,0],[.42,0],[.21,.36]])for(let k=0;k<3;k++)cylinder(g,.21,.16,k%2?0xf8fafc:0x1f2937,x+dx,.08+k*.16,1.1+dz)
  if(this.artStyle==='detailed'&&this.assets)void this.assets.placeModel('nature.tree.oak.01',[{x:-4.6,y:0,z:-1.4,height:2.2},{x:4.6,y:0,z:-1.4,height:2.2,rotationY:2},{x:-3.3,y:0,z:1.5,height:1.5,rotationY:1},{x:3.3,y:0,z:1.5,height:1.5,rotationY:3}]).catch(()=>{})
  else for(const x of [-4.6,4.6]){cylinder(g,.14,.7,0x7c4a2a,x,.35,-1.4);ball(g,.7,0x4d9a4a,x,1.2,-1.4)}
 }
 protected play(i:PlayerInput){if(i.inputType==='axis'&&this.finishAt===null)this.logic.set(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y))}
 protected simulate(dt:number,now:number){if(this.finishAt!==null)return;const e=this.logic.step(dt,now);for(const id of e.skids){const p=this.logic.players[id],r=this.cars.get(id)!,q=pose(p.distance,r.lane);this.spark(id,q.x,.4,q.z,0xfbbf24,12);this.ctx.audio.fail();this.prompt(id,'彎道超速！打滑')}for(const id of e.outs){this.ctx.audio.fail();this.prompt(id,'被套圈淘汰',undefined,true)}for(const id of e.finished){this.ctx.audio.success();this.prompt(id,'完成 '+this.logic.laps+' 圈！',undefined,true)}if(this.logic.over(now)){this.finishAt=now;this.ctx.sendToPlayers({locked:true,prompt:'比賽結束'})}}
 protected renderGame(_dt:number,now:number){for(const [id,r] of this.cars){const p=this.logic.players[id],q=pose(p.distance,r.lane),skid=now<p.skidUntil;r.g.position.set(q.x,.05,q.z);r.g.rotation.y=q.angle+(skid?Math.sin(now*24)*.95:0);r.g.visible=p.outAt===null||now-p.outAt<.75;this.chars.get(id)!.setAnimation(p.outAt!==null?'lose':skid?'hit':'idle')}
 this.engine.canvas.dataset.previewSpeedway=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),now})}
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>{const r=this.logic.players[p.id];return [p.id,r.finishAt!==null?'完成 '+this.logic.laps+' 圈':r.outAt!==null?'套圈淘汰':(r.distance/LAP).toFixed(2)+' 圈（'+r.distance.toFixed(2)+' m）']}))}
 protected isOver(){return this.finishAt!==null&&this.now-this.finishAt>=1}
 protected disconnect(id:string){this.logic.clear(id)}
 protected reconnect(id:string){this.prompt(id,'彎道減速',undefined,this.logic.players[id].outAt!==null||this.finishAt!==null)}
 protected extraHud(g:CanvasRenderingContext2D){const lap=Math.max(0,...Object.values(this.logic.players).map(p=>p.distance/LAP));draw.statusLine(g,'領先 '+Math.min(this.logic.laps,lap).toFixed(2)+' / '+this.logic.laps+' 圈｜彎道安全速度 '+SAFE,29)}
}
export default defineGame({gameId:'144-slot-speedway',thumbnail:'🏎️',instructions:({laps})=>['搖桿推得越遠油門越大，放開就減速，不需控制轉向。','橙色區域是彎道，進彎前降低油門避免打滑；落後整圈會淘汰。','率先'+(laps?'完成 '+laps+' 圈':'跑完指定圈數')+'獲勝，60秒無人完賽則平手。'],controller:{type:'joystick'},scoring:{unit:'競速分'},create:ctx=>new Game(ctx)})
