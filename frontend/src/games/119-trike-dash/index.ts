import * as THREE from 'three'
import { defineGame, draw, type GameContext, type PlayerInput } from '@/sdk'
import { ExpansionRound, ball, box, cylinder, mesh, mat, clamp, power } from '@/sdk/expansion-round'
import {TrikeLogic,DISTANCE} from './logic'
class Game extends ExpansionRound{
 private logic!:TrikeLogic
 private bikes=new Map<string,{g:THREE.Group;wheels:THREE.Group[];pedals:THREE.Group;lane:number;angle:number}>()
 private last=new Map<string,number>()
 constructor(ctx:GameContext){super(ctx,'三輪車衝刺','快速搖晃踩踏｜保持節奏衝向終點')}
 protected setup(){
  this.logic=new TrikeLogic(this.ctx.players.map(p=>p.id),this.ctx.duration)
  const n=this.ctx.players.length,w=n*2.6
  box(this.field,36,.28,w+1,0x394d59,0,-.16,0)
  box(this.field,38,.3,w+5,0x70a94f,0,-.5,0)
  for(let i=0;i<=n;i++)box(this.field,36,.03,.045,0xe2e8f0,0,.015,(i-n/2)*2.6)
  for(let k=0;k<12;k++)for(let j=0;j<2;j++)box(this.field,.5,.04,(w+1)/12,(k+j)%2?0x111827:0xf8fafc,16+j*.5,.025,(k-5.5)*(w+1)/12)
  for(const x of [-16,-8,0,8,16])for(const z of [-w/2-1.5,w/2+1.5]){box(this.field,.25,.7,.25,0xf8fafc,x,.35,z);box(this.field,2,.2,.2,0xe85959,x+1,.65,z)}
  this.ctx.players.forEach((p,i)=>{const lane=(i-(n-1)/2)*2.6,g=new THREE.Group();g.position.set(-15,0,lane);this.field.add(g)
   box(g,1.18,.16,.18,p.hex,0,.58,0);box(g,.23,.6,.2,p.hex,.52,.67,0)
   box(g,.45,.12,.38,0x20242d,-.2,.79,0);box(g,.16,.13,.87,0x64748b,.62,1.13,0)
   const wheels:THREE.Group[]=[]
   for(const [x,z,r] of [[.64,0,.49],[-.65,-.46,.35],[-.65,.46,.35]]){
    const wheel=new THREE.Group();wheel.position.set(x,r,z);g.add(wheel)
    const tire=mesh(wheel,new THREE.TorusGeometry(r-.08,.09,8,20),mat(0x1e293b))
    for(let k=0;k<5;k++){const spoke=box(wheel,.045,r*1.7,.055,0xcbd5e1);spoke.rotation.z=k*Math.PI/5}
    wheels.push(wheel)
   }
   const pedals=new THREE.Group();pedals.position.set(.18,.42,0);g.add(pedals);box(pedals,.65,.09,.65,0xb0bec5)
   const c=this.character(p.id,g,-.18,.78,0);c.root.scale.setScalar(.76);c.setFacing(0)
   this.bikes.set(p.id,{g,wheels,pedals,lane,angle:0})
  })
  this.camPos.set(0,Math.max(23,w*1.35),33);this.camLook.set(0,.5,0)
 }
 protected play(i:PlayerInput){if(i.inputType!=='shake')return;if(this.logic.pedal(i.playerId,power(i.inputData?.power),this.now)){this.ctx.audio.beep(230+this.logic.riders[i.playerId].v*8,.035,'triangle',.02)}}
 protected simulate(dt:number,now:number){const before=Object.fromEntries(Object.entries(this.logic.riders).map(([id,r])=>[id,r.finish]));this.logic.step(dt,now);for(const p of this.ctx.players){const r=this.logic.riders[p.id];if(r.finish!==null&&before[p.id]===null){this.ctx.audio.success();this.spark(p.id,16,.8,this.bikes.get(p.id)!.lane,0xfacc15,10);this.prompt(p.id,'抵達終點！',r.finish.toFixed(2)+' 秒',true)}else if(r.finish===null&&now-(this.last.get(p.id)??-1)>.4){this.last.set(p.id,now);this.prompt(p.id,'繼續踩踏！',Math.floor(r.x)+' / '+DISTANCE+' m')}}}
 protected renderGame(dt:number,_now:number){for(const [id,b] of this.bikes){const r=this.logic.riders[id];b.g.position.x=-15+r.x/DISTANCE*31;b.angle-=dt*r.v*1.9;b.wheels.forEach(w=>w.rotation.z=b.angle);b.pedals.rotation.z=b.angle;this.chars.get(id)?.setAnimation(r.finish!==null?'victory':r.v>.7?'run':'idle',clamp(r.v/12,.8,3))}}
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(Object.entries(this.logic.riders).map(([id,r])=>[id,r.finish===null?Math.floor(r.x)+' m':r.finish.toFixed(2)+' 秒']))}
 protected isOver(){return this.logic.over||super.isOver()}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'終點 '+DISTANCE+' m',960,126,30,'#fef08a')}
 protected reconnect(id:string){const r=this.logic.riders[id];this.prompt(id,r.finish===null?'繼續踩踏！':'已完賽',r.finish===null?Math.floor(r.x)+' m':r.finish.toFixed(2)+' 秒',r.finish!==null)}
}
export default defineGame({gameId:'119-trike-dash',thumbnail:'🚲',instructions:['持續有節奏地搖晃手機模擬踩踏，也可以快速點擊備援按鍵。','連續踩踏累積動能，停下就會慢慢減速。','最先到達260公尺終點的人勝，30秒未完賽依距離排名。'],controller:{type:'shake',safetyNotice:true},scoring:{unit:'距離／完賽時間'},create:ctx=>new Game(ctx)})
