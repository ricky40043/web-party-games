import * as THREE from 'three'
import {defineGame,draw,teams,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {barPins} from '@/animations/holds'
import {BalloonTeamLogic} from './logic'

type PumpRig={piston:THREE.Group;gauge:THREE.Mesh;gaugeX:number}
type BalloonRig={root:THREE.Group;x:number;color:number}
class Game extends ExpansionRound{
 private logic!:BalloonTeamLogic
 private pumps=new Map<string,PumpRig>()
 private balloons=new Map<string,BalloonRig>()
 private finishAt:number|null=null
 private nextSync=0
 constructor(ctx:GameContext){super(ctx,'團隊氣球爆破競速','按住吸氣｜滿格放開｜先爆破獲勝')}
 protected setup(){
  const groups=teams.makeTeams(this.ctx.players.map(p=>p.id),2,this.ctx.random)
  this.logic=new BalloonTeamLogic(groups,this.ctx.duration,this.ctx.options?.burstPressure)
  groups.forEach((t,k)=>{
   const x=k===0?-6.5:6.5,color=k===0?0xf43f5e:0x3b82f6,stage=new THREE.Group();stage.position.x=x;this.field.add(stage)
   box(stage,11.8,.65,11.6,color,0,-.33,0)
   box(stage,11.45,.12,11.25,0x314761,0,.04,0)
   for(let j=0;j<8;j++)box(stage,1.1,.03,.15,color,(j-3.5)*1.35,.12,5.15)
   for(const side of [-1,1]){cylinder(stage,.11,2.8,0xe2e8f0,side*5.1,1.4,-4.7);box(stage,.8,.55,.08,color,side*5.1,2.6,-4.7)}
   for(const side of [-1,1]){
    box(stage,.25,.15,10.9,0xfbbf24,side*5.5,.14,0)
    box(stage,.45,3.4,.45,0x64748b,side*4.8,-1.95,-4.7)
    box(stage,.45,3.4,.45,0x64748b,side*4.8,-1.95,4.7)
    for(let j=0;j<8;j++)box(stage,.26,.16,.5,0x1e293b,side*5.5,.18,-4.8+j*1.35)
   }
   const balloon=new THREE.Group();stage.add(balloon);balloon.position.set(0,2.4,-2.6)
   ball(balloon,1.6,color);ball(balloon,.57,color,-.98,1.2,0);ball(balloon,.57,color,.98,1.2,0)
   const muzzle=ball(balloon,.6,0xffe7c2,0,-.32,1.32);muzzle.scale.set(1,.75,.53)
   for(const sx of [-1,1]){ball(balloon,.19,0xffffff,sx*.54,.24,1.43);ball(balloon,.09,0x1e293b,sx*.54,.24,1.61)}
   ball(balloon,.14,0x334155,0,-.23,1.68)
   cylinder(stage,.28,.35,color,0,.5,-2.6)
   cylinder(stage,.055,1.25,0xffd166,0,1,-2.6)
   this.balloons.set(t.id,{root:balloon,x,color})
   t.members.forEach((id,i)=>{
    const sx=(i-(t.members.length-1)/2)*2.6
    const c=this.character(id,stage,sx,.1,2.52);c.root.scale.setScalar(.85);c.setFacing(0)
    cylinder(stage,.48,.16,color,sx,.19,3.15)
    cylinder(stage,.27,.8,0xe2e8f0,sx,.64,3.15)
    const piston=new THREE.Group();stage.add(piston);piston.position.set(sx,.95,3.15)
    cylinder(piston,.09,.65,0x94a3b8,0,-.19,0)
    box(piston,.83,.16,.34,color,0,.18,0)
    // Gauge in front of each pump, facing the camera.
    box(stage,1.65,.28,.12,0x101827,sx,1.02,3.71)
    const gauge=box(stage,1.48,.16,.14,0x4ade80,sx,1.02,3.79)
    this.pumps.set(id,{piston,gauge,gaugeX:sx})
    const hose=mesh(stage,new THREE.TorusGeometry(.48,.075,6,20,Math.PI),mat(0xfbbf24),sx,.24,2.45);hose.rotation.x=Math.PI/2
   })
  })
  this.camPos.set(0,18.5,31);this.camLook.set(0,1.5,0)
 }
 private sync(id:string){const p=this.logic.pumps[id],t=this.logic.teamOf[id];this.prompt(id,this.logic.ended?'回合結束':p.heldAt===null?'按住吸氣！':this.logic.gauge(id,this.now)>=.99?'滿格，放開！':'吸氣中…',(100*this.logic.pressure[t]/this.logic.target).toFixed(0)+'%',this.logic.ended)}
 protected begin(){this.ctx.players.forEach(p=>this.sync(p.id))}
 protected play(i:PlayerInput){
  if(this.finishAt!==null||this.logic.ended)return
  if(i.inputType==='press'&&this.logic.press(i.playerId,this.now)){this.sync(i.playerId);this.ctx.audio.tick()}
  if(i.inputType==='release'){
   const air=this.logic.release(i.playerId,this.now)
   if(air>0){this.ctx.audio.hit();const t=this.logic.teamOf[i.playerId],b=this.balloons.get(t)!;this.spark(i.playerId,b.x,2.5,-2.6,b.color,3)}
   this.sync(i.playerId)
  }
 }
 protected simulate(_dt:number,now:number){
  if(this.finishAt!==null)return
  this.logic.step(now)
  if(this.logic.ended){
   this.finishAt=now
   if(this.logic.winner){const b=this.balloons.get(this.logic.winner)!;const group=this.logic.groups.find(t=>t.id===this.logic.winner)!;this.spark(group.members[0],b.x,3.6,-2.6,b.color,32);this.particles.spawnConfetti(b.x,3.6,-2.6,36);this.ctx.audio.success()}
   for(const p of this.ctx.players)this.prompt(p.id,this.logic.winner===null?'時間到，平手！':this.logic.teamOf[p.id]===this.logic.winner?'氣球爆破！':'對手率先爆破',undefined,true)
  }else if(now>=this.nextSync){this.nextSync=now+.25;this.ctx.players.forEach(p=>this.sync(p.id))}
 }
 protected renderGame(dt:number,now:number){
  for(const [id,r] of this.pumps){const p=this.logic.pumps[id],fill=this.logic.gauge(id,now)
   r.piston.position.y=THREE.MathUtils.lerp(r.piston.position.y,.95+fill*.85,Math.min(1,dt*14))
   r.gauge.scale.x=Math.max(.001,fill);r.gauge.position.x=r.gaugeX-(1-fill)*.74
   ;(r.gauge.material as THREE.MeshStandardMaterial).color.setHex(fill>.94?0xfbbf24:0x4ade80)
   const c=this.chars.get(id)!;c.setAnimation(p.heldAt!==null?'attack':now-p.lastRelease<.25?'swing':'idle');c.stepUp(1.2,.1);c.pin(barPins(r.piston,.24,.18))
  }
  for(const [t,b] of this.balloons){
   const fill=this.logic.pressure[t]/this.logic.target,target=.64+fill*.78
   b.root.visible=this.logic.winner!==t
   b.root.scale.setScalar(THREE.MathUtils.lerp(b.root.scale.x,target*(1+Math.max(0,fill-.8)*.1*Math.sin(now*22)),Math.min(1,dt*9)))
   b.root.position.y=1.4+b.root.scale.y*1.85
  }
 }
 protected scores(){return this.logic.scores()}
 protected teams(){return this.logic.teamOf}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>{const t=this.logic.teamOf[p.id],group=this.logic.groups.find(g=>g.id===t)!;return [p.id,group.name+(this.logic.ended&&this.logic.winner===null?'平手 · ':' · ')+(100*this.logic.pressure[t]/this.logic.target).toFixed(0)+'% · '+this.logic.pumps[p.id].pumps+' 次']}))}
 protected isOver(){return this.finishAt!==null&&this.now-this.finishAt>=1.1}
 protected disconnect(id:string){this.logic.disconnect(id)}
 protected reconnect(id:string){this.sync(id)}
 protected extraHud(g:CanvasRenderingContext2D){
  this.logic.groups.forEach((t,k)=>{
   const x=k===0?770:1410,fill=this.logic.pressure[t.id]/this.logic.target,color=k===0?'#fb7185':'#60a5fa'
   draw.roundRect(g,x-130,98,260,82,20,'rgba(15,23,42,.8)')
   draw.text(g,t.name+' '+Math.floor(fill*100)+'%',x,124,29,color)
   draw.roundRect(g,x-110,153,220,18,9,'#1e293b','#e2e8f0',2)
   if(fill>0)draw.roundRect(g,x-108,155,216*fill,14,7,color)
  })
 }
}
export default defineGame({gameId:'130-balloon-team-burst',thumbnail:'🎈',instructions:['自動分成紅藍兩隊，共用各隊一顆氣球。','按住吸氣，注意主畫面幫浦量表；滿格時放開才有最多氣量。','30秒內先爆破的隊伍勝；若都未爆破則平手。奇數人依隊伍人數補正充氣量。'],controller:{type:'hold-release',label:'按住吸氣'},scoring:{unit:'團隊分'},create:ctx=>new Game(ctx)})
