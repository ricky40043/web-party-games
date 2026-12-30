import * as THREE from 'three'
import { defineGame, draw, type GameContext, type PlayerInput } from '@/sdk'
import { ExpansionRound, box, clamp, power } from '@/sdk/expansion-round'
import { buildTrike, type Trike } from './trike'
import { TrikeLogic, DISTANCE } from './logic'
class Game extends ExpansionRound{
 private logic!:TrikeLogic
 private bikes=new Map<string,{g:THREE.Group;trike:Trike;lane:number}>()
 private last=new Map<string,number>()
 private dustAt=new Map<string,number>()
 constructor(ctx:GameContext){super(ctx,'三輪車衝刺','快速搖晃踩踏｜保持節奏衝向終點')}
 protected setup(){
  this.logic=new TrikeLogic(this.ctx.players.map(p=>p.id),this.ctx.duration,this.ctx.options?.finish ?? DISTANCE)
  const n=this.ctx.players.length,w=n*2.6
  box(this.field,36,.28,w+1,0x394d59,0,-.16,0)
  box(this.field,38,.3,w+5,0x70a94f,0,-.5,0)
  for(let i=0;i<=n;i++)box(this.field,36,.03,.045,0xe2e8f0,0,.015,(i-n/2)*2.6)
  for(let k=0;k<12;k++)for(let j=0;j<2;j++)box(this.field,.5,.04,(w+1)/12,(k+j)%2?0x111827:0xf8fafc,16+j*.5,.025,(k-5.5)*(w+1)/12)
  for(const x of [-16,-8,0,8,16])for(const z of [-w/2-1.5,w/2+1.5]){box(this.field,.25,.7,.25,0xf8fafc,x,.35,z);box(this.field,2,.2,.2,0xe85959,x+1,.65,z);box(this.field,.18,2.25,.18,0xf8fafc,x,1.13,z);box(this.field,1.15,.7,.08,x===16?0xfbbf24:0x38bdf8,x+.5,1.95,z)}
  this.ctx.players.forEach((p,i)=>{const lane=(i-(n-1)/2)*2.6,g=new THREE.Group();g.position.set(-15,0,lane);this.field.add(g)
   const c=this.character(p.id,g,-.2,.1,0);c.root.scale.setScalar(.76);c.setFacing(Math.PI/2)
   this.bikes.set(p.id,{g,trike:buildTrike(g,this.assets!,p.hex),lane})
  })
  this.camPos.set(0,Math.max(23,w*1.35),33);this.camLook.set(0,.5,0)
 }
 protected play(i:PlayerInput){if(i.inputType!=='shake')return;if(this.logic.pedal(i.playerId,power(i.inputData?.power),this.now)){this.ctx.audio.beep(230+this.logic.riders[i.playerId].v*8,.035,'triangle',.02)}}
 protected simulate(dt:number,now:number){const before=Object.fromEntries(Object.entries(this.logic.riders).map(([id,r])=>[id,r.finish]));this.logic.step(dt,now);for(const p of this.ctx.players){const r=this.logic.riders[p.id];if(r.finish!==null&&before[p.id]===null){this.ctx.audio.success();this.spark(p.id,16,.8,this.bikes.get(p.id)!.lane,0xfacc15,10);this.particles.spawnConfetti(16,1.8,this.bikes.get(p.id)!.lane,18);this.prompt(p.id,'抵達終點！',r.finish.toFixed(2)+' 秒',true)}else if(r.finish===null&&now-(this.last.get(p.id)??-1)>.4){this.last.set(p.id,now);this.prompt(p.id,'繼續踩踏！',Math.floor(r.x)+' / '+this.logic.finish+' m')}}}
 protected renderGame(dt:number,now:number){let min=Infinity,max=-Infinity;for(const [id,b] of this.bikes){const r=this.logic.riders[id];b.g.position.x=-15+r.x/this.logic.finish*31;min=Math.min(min,b.g.position.x);max=Math.max(max,b.g.position.x);if(this.started&&r.finish===null&&r.v>5&&now-(this.dustAt.get(id)??-1)>.2){this.dustAt.set(id,now);this.particles.spawnDust(b.g.position.x-.75,.09,b.lane,2)}const c=this.chars.get(id)!;b.trike.roll(b.g.position.x+15);b.trike.seat(c,r.finish!==null,now);c.setAnimation(r.finish!==null&&!b.trike.ready?'victory':r.v>.7?'run':'idle',clamp(r.v/12,.8,3))}if(this.started&&Number.isFinite(min)&&Number.isFinite(max)){const mid=(min+max)/2,spread=max-min,w=this.ctx.players.length*2.6,k=Math.min(1,dt*4);this.camLook.x=THREE.MathUtils.lerp(this.camLook.x,mid,k);this.camPos.lerp(new THREE.Vector3(mid,Math.max(12,w*.95+spread*.28),Math.max(18,w*.85+spread*.62)),k);this.engine.camera.position.copy(this.camPos);this.engine.camera.lookAt(this.camLook)}}
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(Object.entries(this.logic.riders).map(([id,r])=>[id,r.finish===null?Math.floor(r.x)+' m':r.finish.toFixed(2)+' 秒']))}
 protected isOver(){return this.logic.over||super.isOver()}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'領先 '+Math.floor(Math.max(0,...Object.values(this.logic.riders).map(r=>r.x)))+' / '+this.logic.finish+' m',30)}
 protected reconnect(id:string){const r=this.logic.riders[id];this.prompt(id,r.finish===null?'繼續踩踏！':'已完賽',r.finish===null?Math.floor(r.x)+' m':r.finish.toFixed(2)+' 秒',r.finish!==null)}
}
export default defineGame({gameId:'119-trike-dash',thumbnail:'🚲',instructions: ({ finish }) => [
    '有節奏地搖手機，或快速點按鈕，讓三輪車前進。',
    '一直踩就會加速，停下來會慢慢變慢。',
    finish ? `先騎完 ${finish} 公尺的人贏。時間到還沒到終點就比距離。` : '先到終點的人贏。時間到還沒到終點就比距離。',
  ],controller:{type:'shake',safetyNotice:true},scoring:{unit:'距離／完賽時間'},create:ctx=>new Game(ctx)})
