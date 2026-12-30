import { createTree } from '@/sdk/three/stage'
import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder,mesh,mat,clamp} from '@/sdk/expansion-round'
import { ROUNDS,PhotoLogic,cameraPosition,RADIUS,SHOT} from './logic'
class Game extends ExpansionRound{
 private logic!:PhotoLogic
 private cameras:THREE.Group[]=[]
 private lights:THREE.Mesh[]=[]
 private lastPhase=''
 constructor(ctx:GameContext){super(ctx,'搶鏡頭大作戰','跑到相機正前方｜推開對手｜搶照片中央')}
 protected setup(){
  this.logic=new PhotoLogic(this.ctx.players.map(p=>p.id),this.ctx.random, this.ctx.options?.roundCount ?? ROUNDS)
  cylinder(this.field,10,.35,0xcaa77a,0,-.2,0);cylinder(this.field,RADIUS,.18,0xa64655,0,.02,0)
  const ring=mesh(this.field,new THREE.TorusGeometry(RADIUS-.13,.08,8,64),mat(0xffd66b),0,.14,0);ring.rotation.x=Math.PI/2
  for(let i=0;i<5;i++){
   const pos=cameraPosition(i),cam=new THREE.Group();cam.position.set(pos.x*.83,0,pos.y*.83);cam.rotation.y=Math.atan2(-pos.x,-pos.y);this.field.add(cam)
   cylinder(cam,.75,.15,0x334155,0,.07,0)
   for(const x of [-.38,0,.38]){const leg=box(cam,.09,1.2,.1,0x64748b,x,.6,0);leg.rotation.z=x*.45}
   box(cam,.85,.61,.58,0x202d41,0,1.48,0);const lens=cylinder(cam,.32,.5,0x64748b,0,1.49,.42);lens.rotation.x=Math.PI/2
   ball(cam,.26,0x273d68,0,1.49,.65)
   box(cam,.36,.21,.18,0xf1f5f9,0,1.93,0)
   this.cameras.push(cam)
   const light=mesh(this.field,new THREE.CircleGeometry(.68,32),new THREE.MeshBasicMaterial({color:0xfacc15,transparent:true,opacity:.75,side:THREE.DoubleSide}));light.rotation.x=-Math.PI/2;light.position.set(pos.x*.64,.135,pos.y*.64);this.lights.push(light)
  }
  for(let k=0;k<12;k++){const a=k*Math.PI/6,x=Math.cos(a)*11,z=Math.sin(a)*11;this.field.add(createTree(x,z,z>6?.52:.72));cylinder(this.field,.22,.18,0xf9dfae,x,.16,z)}
  for(let k=0;k<16;k++){const a=k*Math.PI/8;const tile=box(this.field,.48,.025,.12,0xf4c989,Math.cos(a)*(RADIUS-.45),.14,Math.sin(a)*(RADIUS-.45));tile.rotation.y=-a}
  for(const p of this.ctx.players)this.character(p.id)
  this.camPos.set(0,18,25);this.camLook.set(0,.7,0)
 }
 protected play(i:PlayerInput){
  if(i.inputType==='axis')this.logic.set(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y))
  if(i.inputType==='press'&&i.inputData?.id==='a'&&this.logic.phase==='move'){
   const p=this.logic.players[i.playerId],before=p.lastPunch,hits=this.logic.punch(i.playerId,this.now)
   if(p.lastPunch!==before){this.chars.get(i.playerId)?.setAnimation('attack');this.ctx.audio.whoosh();for(const id of hits){const q=this.logic.players[id];this.spark(id,q.x,.9,q.y,0xffdd80,5);this.ctx.audio.hit()}}
  }
 }
 protected simulate(dt:number,now:number){
  if(this.logic.step(dt,now)){
   if(this.logic.phase==='photo'){this.ctx.audio.beep(880,.08,'triangle');const pos=cameraPosition(this.logic.camera);this.particles.spawnSparks(pos.x*.83,2.1,pos.y*.83,0xfff2c5,10);for(const p of this.ctx.players)this.prompt(p.id,'拍照 +'+this.logic.players[p.id].photo+' 分',this.logic.players[p.id].score+' 分',true)}
   else if(this.logic.phase==='move'){this.ctx.audio.tick();for(const p of this.ctx.players)this.prompt(p.id,'搶到照片中央！',this.logic.players[p.id].score+' 分')}
  }
 }
 protected renderGame(dt:number,now:number){
  const photo=this.logic.phase==='photo',pos=cameraPosition(this.logic.camera)
  if(photo){
   if(this.lastPhase!=='photo'){this.engine.camera.position.set(pos.x,3.6,pos.y);this.engine.camera.lookAt(0,1.05,0)}
  }else{this.engine.camera.position.copy(this.camPos);this.engine.camera.lookAt(this.camLook)}
  this.lastPhase=this.logic.phase
  this.cameras.forEach((c,k)=>{c.scale.setScalar(k===this.logic.camera?1.14:1);c.visible=!photo||k!==this.logic.camera})
  this.lights.forEach((l,k)=>{l.visible=!photo&&k===this.logic.camera;l.scale.setScalar(1+.1*Math.sin(now*8))})
  for(const [id,c] of this.chars){const p=this.logic.players[id];c.root.position.set(p.x,.13,p.y);if(photo)c.setFacing(Math.atan2(pos.x-p.x,pos.y-p.y));else if(Math.hypot(p.vx,p.vy)>.1)c.setFacing(Math.atan2(p.dirX,p.dirY));c.setAnimation(photo?'victory':now-p.hitAt<.22?'hit':now-p.lastPunch<.25?'attack':Math.hypot(p.vx,p.vy)>.3?'run':'idle');if(photo)c.root.rotation.z=THREE.MathUtils.lerp(c.root.rotation.z,0,Math.min(1,dt*12))}
  this.engine.canvas.dataset.previewPhoto=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),camera:pos,phase:this.logic.phase})
 }
 protected scores(){return this.logic.scores()}
 protected isOver(){return this.logic.phase==='over'||super.isOver()}
 protected disconnect(id:string){this.logic.clear(id)}
 protected reconnect(id:string){this.prompt(id,'搶鏡頭！',this.logic.players[id].score+' 分',this.logic.phase!=='move')}
 protected extraHud(g:CanvasRenderingContext2D){
  draw.statusLine(g,'第 '+this.logic.round+' / '+this.logic.roundCount+' 張',32)
  if(this.logic.phase==='photo'){const age=this.now-this.logic.startedAt-SHOT;g.save();g.strokeStyle='#fff8e8';g.lineWidth=18;g.strokeRect(140,200,1640,665);g.fillStyle='rgba(255,255,255,'+Math.max(0,1-age*8)+')';g.fillRect(140,200,1640,665);g.restore();for(const [id,c] of this.chars){const v=c.root.position.clone().add(new THREE.Vector3(0,2.3,0)).project(this.engine.camera);draw.text(g,'+'+this.logic.players[id].photo,clamp((v.x+1)*960,180,1740),clamp((1-v.y)*540,230,810),34,'#fef08a')}}
  else draw.text(g,Math.max(0,this.logic.startedAt+SHOT-this.now).toFixed(1)+' 秒後拍照',960,167,28)
 }
}
export default defineGame({gameId:'128-photo-scramble',thumbnail:'📸',instructions:({roundCount})=>['黃色提示標記會亮出本輪攝影機的位置，移動到相機正前方。','按推擠鍵可推開前方近距離的對手，注意冷卻時間。',(roundCount?'共拍 '+roundCount+' 次，':'')+'每次依照片中的中央位置及遮擋程度得0～3分，總分最高者勝。'],controller:{type:'joystick',actionButton:'推擠！'},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
