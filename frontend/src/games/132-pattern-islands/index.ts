import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,mesh,mat,cylinder} from '@/sdk/expansion-round'
import {IslandLogic,TILES,R} from './logic'
const COLORS=[0x94a3b8,0xef4444,0xf59e0b,0x22c55e,0x0ea5e9,0x8b5cf6,0xec4899]
const NAMES=['灰色','紅色','橙色','綠色','藍色','紫色','粉色']
class Game extends ExpansionRound{
 private logic!:IslandLogic
 private tiles:THREE.Group[]=[]
 private beacon!:THREE.Mesh
 private finishAt:number|null=null
 constructor(ctx:GameContext){super(ctx,'彩島求生賽','看色牌與數字｜搶上安全島')}
 protected setup(){
  this.logic=new IslandLogic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration, (this.ctx.options?.sinkMs ?? 950) / 1000)
  mesh(this.field,new THREE.CylinderGeometry(15,15,.3,48),mat(0x167fa5),0,-2.6,0)
  TILES.forEach((t,k)=>{
   const g=new THREE.Group();g.position.set(t.x,0,t.y);this.field.add(g)
   mesh(g,new THREE.CylinderGeometry(R,R*.87,.6,6),mat(COLORS[k]),0,-.3,0)
   for(let j=0;j<=k;j++){const a=j*2*Math.PI/(k+1),m=ball(g,.15,0xffffff,Math.cos(a)*.87,.04,Math.sin(a)*.87);m.scale.y=.2}
   this.tiles.push(g)
  })
  box(this.field,3.6,.6,2.1,0x475569,0,-.3,-10.3)
  cylinder(this.field,.16,3.5,0x64748b,0,1.7,-10.3)
  this.beacon=box(this.field,2.4,1.8,.25,COLORS[this.logic.target],0,3.3,-10.3)
  for(let k=0;k<16;k++){const a=k*Math.PI/8;const r=11.6+Math.sin(k*9)*.8;const m=mesh(this.field,new THREE.ConeGeometry(.36,1.3,5),mat(0x55c7b5),Math.cos(a)*r,-2,Math.sin(a)*r);m.rotation.z=.28;const wave=box(this.field,1.1,.02,.09,0x8ee3ee,Math.cos(a)*(r+1.5),-2.43,Math.sin(a)*(r+1.5));wave.rotation.y=-a}
  for(const p of this.ctx.players){const s=this.logic.players[p.id];this.character(p.id,this.field,s.x,0,s.y)}
  this.camPos.set(0,22,28);this.camLook.set(0,0,-.7)
 }
 private sync(id:string){const p=this.logic.players[id];this.prompt(id,p.outAt!==null?'已淘汰':'安全島 '+(this.logic.target+1)+' 號 '+NAMES[this.logic.target],undefined,p.outAt!==null||this.finishAt!==null)}
 protected begin(){this.ctx.players.forEach(p=>this.sync(p.id))}
 protected play(i:PlayerInput){if(this.finishAt!==null)return;if(i.inputType==='axis')this.logic.setStick(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y));if(i.inputType==='press'&&this.logic.action(i.playerId,this.now))this.ctx.audio.whoosh()}
 protected simulate(dt:number,now:number){
  if(this.finishAt!==null)return
  const e=this.logic.step(dt,now)
  for(const id of e.falls){const p=this.logic.players[id];this.particles.spawnSparks(p.x,.05,p.y,0x7dd3fc,13);this.ctx.audio.fail();this.sync(id)}
  for(const id of e.stuns){const p=this.logic.players[id];this.spark(id,p.x,.8,p.y,0xfbbf24,5);this.ctx.audio.hit()}
  if(e.changed){this.ctx.audio.tick();this.particles.spawnSparks(0,3.3,-10.3,COLORS[this.logic.target],8);this.ctx.players.forEach(p=>this.sync(p.id))}
  if(this.logic.over(now)){this.finishAt=now;this.ctx.players.forEach(p=>this.sync(p.id))}
 }
 protected renderGame(dt:number,now:number){
  this.tiles.forEach((g,i)=>{const y=this.logic.phase==='sink'&&i!==this.logic.target?-2.7:0;g.position.y=THREE.MathUtils.lerp(g.position.y,y,Math.min(1,dt*7))})
  ;(this.beacon.material as THREE.MeshStandardMaterial).color.setHex(COLORS[this.logic.target])
  for(const p of this.ctx.players){const s=this.logic.players[p.id],c=this.chars.get(p.id)!,age=s.outAt===null?0:Math.max(0,now-s.outAt)
   c.root.visible=s.outAt===null||age<1.25
   c.root.position.set(s.x,s.outAt===null?this.logic.height(s,now):-age*age*3.5,s.y)
   c.setFacing(Math.atan2(s.faceX,s.faceY))
   c.setAnimation(s.outAt!==null?'lose':now<s.stunUntil?'hit':s.jumpAt!==null?'jump':Math.hypot(s.vx,s.vy)>.3?'run':'idle')
  }
  this.engine.canvas.dataset.previewIslands=JSON.stringify({target:TILES[this.logic.target],players:this.ctx.players.map(p=>this.logic.players[p.id]),phase:this.logic.phase})
 }
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>{const out=this.logic.players[p.id].outAt;return [p.id,out===null?'存活':out.toFixed(2)+' 秒']}))}
 protected isOver(){return this.finishAt!==null&&this.now-this.finishAt>=1.1}
 protected disconnect(id:string){this.logic.clear(id)}
 protected reconnect(id:string){this.sync(id)}
 protected extraHud(g:CanvasRenderingContext2D){draw.roundRect(g,640,100,320,62,20,'#'+COLORS[this.logic.target].toString(16).padStart(6,'0'),'#ffffff',3);draw.text(g,(this.logic.target+1)+' 號 '+NAMES[this.logic.target],800,131,31);draw.roundRect(g,1180,100,300,52,24,'rgba(15,23,42,.8)');draw.text(g,'剩餘 '+this.logic.survivors.length+' 人｜'+Math.max(0,this.logic.deadline-this.now).toFixed(1)+' 秒',1330,126,28,'#fef08a')}
}
export default defineGame({gameId:'132-pattern-islands',thumbnail:'🏝️',instructions:['觀察大螢幕的顏色及數字，移動到指定的安全島。','其他島會下沉；用跳躍跨越邊緣，空中再按可重踏使附近對手短暫暈眩。','落水淘汰，最後存活者勝；60秒仍多人存活則平手。'],controller:{type:'joystick',actionButton:'跳／重踏'},scoring:{unit:'生存分'},create:ctx=>new Game(ctx)})
