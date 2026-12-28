import * as THREE from 'three'
import { defineGame, type GameContext, type PlayerInput } from '@/sdk'
import { ExpansionRound, ball, box, cylinder, mesh, mat, power } from '@/sdk/expansion-round'
import { palmsOn } from '@/animations/holds'
import { JarLogic, COUNT } from './logic'
class Game extends ExpansionRound{
 private logic!:JarLogic
 private rigs=new Map<string,{jar:THREE.Group;cap:THREE.Mesh;candies:THREE.Mesh[];tray:THREE.Mesh}>()
 private count=new Map<string,number>()
 constructor(ctx:GameContext){super(ctx,'糖罐搖搖樂','先開罐｜搖晃讓糖果穿過窄瓶口')}
 protected setup(){this.logic=new JarLogic(this.ctx.players.map(p=>p.id),this.ctx.random, this.ctx.options?.candyCount ?? COUNT);this.cameraForStations();for(const {p,group} of this.stationGrid(5,6.4)){
  this.character(p.id,group,-.35,0,-1.2).setFacing(Math.atan2(.8,1.4));box(group,3.5,.9,2.7,0xc59665,0,.45,.4)
  box(group,3.55,.07,2.75,0xfce7f3,0,.92,.4)
  for(let j=0;j<6;j++)box(group,.34,.31,.12,j%2?0xffa7c9:0xfef3c7,(j-2.5)*.52,.52,1.79)
  const jar=new THREE.Group();jar.position.set(.45,2.5,.2);group.add(jar)
  const glass=new THREE.MeshStandardMaterial({color:0x9de8ff,transparent:true,opacity:.19,depthWrite:false,side:THREE.DoubleSide,roughness:.18})
  mesh(jar,new THREE.CylinderGeometry(.88,.88,1.8,18,1,true),glass,0,.25,0)
  mesh(jar,new THREE.CylinderGeometry(.38,.88,.5,18,1,true),glass,0,-.9,0)
  const neck=mesh(jar,new THREE.TorusGeometry(.38,.07,8,24),mat(0x8bbbd9),0,-1.15,0);neck.rotation.x=Math.PI/2
  const cap=cylinder(jar,.44,.22,0xfbbf24,0,-1.22,0)
  const colors=[0xef476f,0x4ade80,0xfacc15,0x8b5cf6,0x38bdf8]
  const candies=Array.from({length:this.logic.candyCount},(_,i)=>ball(group,.18,colors[i%colors.length]))
  const tray=cylinder(group,1.28,.14,0x475569,.45,1.02,.2)
  this.rigs.set(p.id,{jar,cap,candies,tray})
 }}
 protected play(i:PlayerInput){if(i.inputType!=='shake')return;if(this.logic.shake(i.playerId,power(i.inputData?.power),this.now)){const j=this.logic.jars[i.playerId];this.chars.get(i.playerId)?.setAnimation('attack',1.8);this.ctx.audio.tick();const n=this.logic.count(i.playerId);if(n!==(this.count.get(i.playerId)??0)){this.count.set(i.playerId,n);this.ctx.audio.score();const rig=this.rigs.get(i.playerId);if(rig){const pos=rig.tray.getWorldPosition(new THREE.Vector3());this.spark(i.playerId,pos.x,pos.y+.35,pos.z,0xffd0e7,7);if(n===this.logic.candyCount)this.particles.spawnConfetti(pos.x,pos.y+.7,pos.z,22)}}this.prompt(i.playerId,j.open?'繼續搖！':'開蓋',n+'/'+this.logic.candyCount+' 顆')}}
 protected simulate(_dt:number,_now:number){}
 protected renderGame(_dt:number,now:number){for(const [id,r] of this.rigs){const j=this.logic.jars[id],age=now-j.shakeAt,k=Math.max(0,1-age/.25),jitter=Math.sin(age*55)*k;r.jar.rotation.z=Number.isFinite(jitter)?jitter*.32:0;r.cap.visible=!j.open;j.candies.forEach((c,i)=>{const m=r.candies[i];if(c.exitAt!==null){const t=Math.max(0,now-c.exitAt);m.position.set(.45+Math.cos(c.angle)*Math.min(.95,t*.9),1.15+Math.max(0,.5-t*1.6),.2+Math.sin(c.angle)*Math.min(.95,t*.9))}else{const h=Math.max(-1.03,.95-(i%4)*.42-c.progress*.65);m.position.set(.45+Math.cos(c.angle+now*k*4)*Math.max(.1,.53-c.progress*.32),2.5+h,.2+Math.sin(c.angle+now*k*4)*.44)}});if(age>.25)this.chars.get(id)?.setAnimation('idle');const c=this.chars.get(id);if(c){const at=r.jar.getWorldPosition(new THREE.Vector3());palmsOn(c,at,.86,at.y-.62+jitter*.12,.5,.1)}}}
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(Object.entries(this.logic.scores()).map(([id,n])=>[id,n+'/'+this.logic.candyCount+' 顆']))}
 protected isOver(){return !!this.logic.winner||super.isOver()}
}
export default defineGame({gameId:'116-candy-jar',thumbnail:'🍬',instructions:['第一次搖晃手機打開罐蓋，或使用按鍵備援。','接著持續搖晃，糖果會沿瓶身逐顆通過窄口掉進盤子。','最先清空全部糖果的人勝；限時 30 秒。'],controller:{type:'shake',safetyNotice:true},scoring:{unit:'顆'},create:ctx=>new Game(ctx)})
