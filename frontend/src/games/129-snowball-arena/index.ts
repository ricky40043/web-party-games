import * as THREE from 'three'
import {defineGame,draw,three,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,ball,cylinder,mesh,mat,box} from '@/sdk/expansion-round'
import {SnowArenaLogic} from './logic'

class Game extends ExpansionRound{
 private logic!:SnowArenaLogic
 private held=new Map<string,THREE.Mesh>()
 private shots:THREE.Mesh[]=[]
 private finishAt:number|null=null
 constructor(ctx:GameContext){super(ctx,'雪球攻防淘汰賽','連按造球｜移動養大｜再按推射')}
 protected setup(){
  this.logic=new SnowArenaLogic(this.ctx.players.map(p=>p.id),this.ctx.duration, this.ctx.options?.buildPresses)
  const r=this.logic.radius
  mesh(this.field,new THREE.CylinderGeometry(r,r*.83,2,64),mat(0x6886ac),0,-1.08,0)
  const snowFloor=mesh(this.field,new THREE.CylinderGeometry(r,r,.16,64),mat(0xf0f9ff),0,-.08,0)
  const edge=mesh(this.field,new THREE.TorusGeometry(r-.12,.075,8,64),mat(0x60a5fa),0,.03,0);edge.rotation.x=Math.PI/2
  for(let k=0;k<24;k++){const a=k*Math.PI/12;const rock=mesh(this.field,new THREE.ConeGeometry(.55+this.ctx.random()*.35,2.4+this.ctx.random()*1.3,5),mat(0x8caac9),Math.cos(a)*(r+1.2),-2.2,Math.sin(a)*(r+1.2));rock.rotation.z=.2*Math.cos(a)}
  for(let k=0;k<8;k++){const a=k*Math.PI/4;const mark=box(this.field,.2,.025,.75,0xb8dcec,Math.cos(a)*r*.86,.02,Math.sin(a)*r*.86);mark.rotation.y=-a;const facet=mesh(this.field,new THREE.IcosahedronGeometry(.55,0),mat(0xb5e5fb),Math.cos(a)*(r+.85),-.45,Math.sin(a)*(r+.85));facet.scale.set(.8,1.4,.8)}
  for(const p of this.ctx.players){const s=this.logic.players[p.id];const c=this.character(p.id,this.field,s.x,0,s.y);c.setFacing(Math.atan2(s.dirX,s.dirY));const b=ball(this.field,1,0xe2f6ff);b.visible=false;this.held.set(p.id,b)}
  for(let j=0;j<24;j++){const b=ball(this.field,1,0xf7fbff);b.visible=false;this.shots.push(b)}
  cylinder(this.field,r+3,.2,0x456891,0,-4,0)
  this.camPos.set(0,r*2.25+3,r*2.75+5);this.camLook.set(0,.7,0)
  this.groupCamera=new three.GroupCameraController({
   preset:'top-down-arena',
   minDistance:11.5,
   maxDistance:Math.max(22,r*3.3),
   bounds:{minX:-r*0.5,maxX:r*0.5,minZ:-r*0.5,maxZ:r*0.5},
  })
  if(this.artStyle==='detailed'&&this.assets){
   this.engine.canvas.dataset.detailedScene='loading'
   void Promise.all([
    this.assets.loadPbrMaterial('material.snow.01',{repeat:[4,4],roughness:0.86,metalness:0.04}).then(m=>{if(!this.destroyed)snowFloor.material=m}),
    this.assets.placeModel('nature.rock.volcanic_face.01',[
     {x:-(r+8),y:-4.3,z:-(r+5),height:13.3,scaleX:.83,scaleZ:.83,rotationY:0.7},
     {x:r+8,y:-4.3,z:-(r+5),height:13.3,scaleX:.83,scaleZ:.83,rotationY:-0.7},
     {x:0,y:-4.3,z:-(r+10),height:15.3,scaleX:.85,scaleZ:.85,rotationY:0.1},
    ]),
    this.assets.placeModel('boss.golem.01',[
     {x:-(r+5.2),y:-1.2,z:-(r+5.8),height:4.2,rotationY:0.45},
    ]),
    this.assets.applyHdri(this.engine.scene,'hdri.snow.01',{asBackground:true,backgroundBlurriness:0.18}),
   ]).then(()=>{if(!this.destroyed)this.engine.canvas.dataset.detailedScene='loaded'})
     .catch(()=>{if(!this.destroyed)this.engine.canvas.dataset.detailedScene='partial'})
  }
 }
 private sync(id:string){const p=this.logic.players[id];this.prompt(id,p.outAt!==null?'已淘汰':p.charge<this.logic.buildPresses?'連按造雪球！':'移動養大雪球，再按推射！',p.charge<this.logic.buildPresses?p.charge+' / '+this.logic.buildPresses:'雪球已成形',p.outAt!==null||this.finishAt!==null)}
 protected begin(){this.ctx.players.forEach(p=>this.sync(p.id))}
 protected play(i:PlayerInput){
  if(this.finishAt!==null)return
  if(i.inputType==='axis')this.logic.setStick(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y))
  if(i.inputType==='press'){const action=this.logic.action(i.playerId,this.now);if(action){if(action==='throw'){this.ctx.audio.whoosh();const p=this.logic.players[i.playerId];this.spark(i.playerId,p.x,.65,p.y,0xe0f2fe,8)}else this.ctx.audio.tick();this.sync(i.playerId)}}
 }
 protected simulate(dt:number,now:number){
  if(this.finishAt!==null)return
  const before=this.ctx.players.map(p=>this.logic.players[p.id].charge)
  const e=this.logic.step(dt,now)
  for(const hit of e.hits){this.spark(hit.id,hit.x,.8,hit.y,0xe0f2fe,13);this.particles.spawnDust(hit.x,.2,hit.y,4);this.ctx.audio.hit()}
  for(const id of e.falls){this.ctx.audio.fail();this.sync(id)}
  this.ctx.players.forEach((p,i)=>{if(before[i]!==this.logic.players[p.id].charge)this.sync(p.id)})
  if(this.logic.over(now)){this.finishAt=now;for(const p of this.ctx.players)this.prompt(p.id,this.logic.players[p.id].outAt===null?'存活！':'已淘汰',undefined,true)}
 }
 protected renderGame(_dt:number,now:number){
  for(const p of this.ctx.players){
   const s=this.logic.players[p.id],c=this.chars.get(p.id)!,b=this.held.get(p.id)!,age=s.outAt===null?0:Math.max(0,now-s.outAt)
   c.root.visible=s.outAt===null||age<1.1
   c.root.position.set(s.x+s.vx*age*.24,-age*age*4,s.y+s.vy*age*.24)
   c.setFacing(Math.atan2(s.dirX,s.dirY))
   c.setAnimation(s.outAt!==null?'lose':now<s.hitUntil?'hit':Math.hypot(s.vx,s.vy)>.25?'run':s.charge>0&&s.charge<this.logic.buildPresses?'attack':'idle')
   const h=this.logic.held(s);b.visible=s.outAt===null&&s.charge>0;b.position.set(h.x,h.r,h.y);b.scale.setScalar(h.r)
  }
  this.shots.forEach((b,i)=>{const s=this.logic.shots[i];b.visible=!!s;if(s){b.position.set(s.x,s.r,s.y);b.scale.setScalar(s.r);b.rotation.x=now*5}})
  this.engine.canvas.dataset.previewSnowArena=JSON.stringify({radius:this.logic.radius,players:this.ctx.players.map(p=>this.logic.players[p.id])})
 }
 protected cameraTargets():three.CameraTarget[]{
  return this.ctx.players.map(p=>{
   const s=this.logic.players[p.id]
   return {id:p.id,x:s.x,y:0,z:s.y,height:2.0,radius:1.3,active:s.outAt===null}
  })
 }
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>{const out=this.logic.players[p.id].outAt;return [p.id,out===null?'存活':out.toFixed(1)+' 秒']}))}
 protected isOver(){return this.finishAt!==null&&this.now-this.finishAt>=1.1}
 protected disconnect(id:string){this.logic.clear(id)}
 protected reconnect(id:string){this.sync(id)}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'剩餘 '+this.logic.survivors.length+' 人',32)}
}
export default defineGame({gameId:'129-snowball-arena',thumbnail:'❄️',instructions:({buildPresses})=>['連按'+(buildPresses?' '+buildPresses+' 次':'')+'動作鍵造出雪球；此時容易遭到攻擊。','用搖桿滾動雪球養大，再按動作鍵朝面向推射；越大擊飛越遠、移動越慢。','兩顆雪球相撞會抵消。掉下平台就淘汰，60秒仍存活者並列勝利。'],controller:{type:'joystick',actionButton:'造球／推射'},scoring:{unit:'生存分'},create:ctx=>new Game(ctx)})
