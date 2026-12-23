import { realSeconds } from '@/sdk/time-scale'
import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {FlagLogic,type Flag} from './logic'
function makeFlag(parent:THREE.Object3D,color:number,x:number,y:number,z:number){const group=new THREE.Group();group.position.set(x,y,z);parent.add(group);cylinder(group,.045,1.25,0xd7b687,0,.62,0);box(group,.68,.46,.045,color,.34,1.0,0);return group}
class Game extends ExpansionRound{
 private logic!:FlagLogic
 private flags!:Record<Flag,THREE.Group>
 private boats=new Map<string,{g:THREE.Group;flags:Record<Flag,THREE.Group>;rope:THREE.Mesh;x:number}>()
 constructor(ctx:GameContext){super(ctx,'雙旗反應挑戰','看清紅白旗｜假動作別按｜錯誤淘汰')}
 protected setup(){this.logic=new FlagLogic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.fakeFromRound)
  box(this.field,35,.4,27,0x318bba,0,-.4,0);box(this.field,8,.6,3.8,0x9b653d,0,.65,-4.7)
  box(this.field,8.2,.16,3.9,0xe4ad6a,0,1,-4.7)
  for(let k=0;k<10;k++)box(this.field,.055,.03,3.7,0xb9824f,(k-4.5)*.77,1.09,-4.7)
  for(const x of [-4.3,4.3]){cylinder(this.field,.14,3.5,0xf8e6b8,x,1.7,-5.9);ball(this.field,.28,0xfbbf24,x,3.48,-5.9)}
  for(let k=0;k<16;k++)box(this.field,1.25,.02,.06,0x84d5e9,(k%8-3.5)*3.8,-.17,k<8?-9:9.5)
  const captain=new THREE.Group();captain.position.set(0,1,-4.7);this.field.add(captain)
  ball(captain,.75,0x8e6749,0,.9,0);ball(captain,.56,0xc29467,0,1.85,0);ball(captain,.22,0xc29467,-.44,2.28,0);ball(captain,.22,0xc29467,.44,2.28,0)
  for(const x of [-.2,.2])ball(captain,.07,0x20242e,x,1.94,.5)
  cylinder(captain,.63,.14,0x273d68,0,2.37,0);cylinder(captain,.45,.25,0x273d68,0,2.52,0)
  this.flags={red:makeFlag(captain,0xef4444,-1.1,.6,0),white:makeFlag(captain,0xf8fafc,.65,.6,0)}
  this.ctx.players.forEach((p,i)=>{const x=(i-(this.ctx.players.length-1)/2)*2.8,g=new THREE.Group();g.position.set(x,0,4.4);this.field.add(g)
   cylinder(g,.94,.62,0xa16b41,0,.1,0);cylinder(g,.98,.13,0x64748b,0,.37,0);cylinder(g,.98,.13,0x64748b,0,-.12,0)
   const c=this.character(p.id,g,0,.42,0)
   const flags={red:makeFlag(g,0xef4444,-.86,.58,0),white:makeFlag(g,0xf8fafc,.48,.58,0)}
   c.hold(flags.red,{aimed:true,hand:'right'});c.hold(flags.white,{aimed:true,hand:'left'})
   const rope=mesh(this.field,new THREE.CylinderGeometry(.045,.045,1,8),mat(0xd3ba86));this.boats.set(p.id,{g,flags,rope,x})
  });this.camPos.set(0,15.5,28);this.camLook.set(0,1,0)}
 private sync(){for(const p of this.ctx.players)this.prompt(p.id,!this.logic.alive.has(p.id)?'已出局':this.logic.answers.has(p.id)?'已回答':this.logic.phase==='reveal'?'等待下一輪':'看大螢幕！',this.logic.points[p.id]+' 次',!this.logic.alive.has(p.id)||this.logic.answers.has(p.id)||this.logic.phase==='reveal')}
 protected begin(){this.sync()}
 protected play(i:PlayerInput){const f=i.inputData?.id;if(i.inputType!=='press'||(f!=='red'&&f!=='white'))return;if(this.logic.answer(i.playerId,f,this.now)){this.ctx.audio.tick();const b=this.boats.get(i.playerId);if(b){const p=b.g.getWorldPosition(new THREE.Vector3());this.spark(i.playerId,p.x,p.y+1.2,p.z,f==='red'?0xef4444:0xf8fafc,4)}this.sync()}}
 protected simulate(_dt:number,now:number){const old=this.logic.phase;if(this.logic.step(now)){if(this.logic.phase==='answer')this.ctx.audio.beep(620,.08);if(this.logic.phase==='reveal'&&old!==this.logic.phase)this.ctx.audio.tick();this.sync()}}
 protected renderGame(dt:number,now:number){const phase=this.logic.phase;for(const f of ['red','white'] as const){const show=phase==='fake'||(phase==='answer'||phase==='reveal')&&f===this.logic.target;this.flags[f].rotation.z=THREE.MathUtils.lerp(this.flags[f].rotation.z,show?0:(f==='red'?1.2:-1.2),Math.min(1,dt*18))}
  for(const [id,b] of this.boats){const out=this.logic.eliminatedAt.get(id),age=out===undefined?0:Math.max(0,now-out);b.g.position.set(b.x,-Math.min(.35,age*.12)+Math.sin(now*2+b.x)*.08,4.4+Math.min(7,age*2.6));b.g.rotation.z=out===undefined?Math.sin(now*2+b.x)*.04:Math.min(.5,age*.16);b.rope.visible=out===undefined
   const start=new THREE.Vector3(clampX(b.x),.7,-2.8),end=b.g.position.clone().add(new THREE.Vector3(0,.25,-.8)),dir=end.clone().sub(start);b.rope.position.copy(start).addScaledVector(dir,.5);b.rope.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),dir.clone().normalize());b.rope.scale.y=dir.length()
   const ans=this.logic.answers.get(id);for(const f of ['red','white'] as const)b.flags[f].rotation.z=ans===f?0:f==='red'?1.25:-1.25
   this.chars.get(id)?.setAnimation(out!==undefined?'lose':ans?'attack':'idle')
  }}
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>[p.id,this.logic.alive.has(p.id)?'存活 · '+this.logic.points[p.id]+' 次':this.logic.points[p.id]+' 次答對']))}
 protected isOver(){return this.logic.phase==='over'||super.isOver()}
 protected reconnect(){this.sync()}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'第 '+this.logic.round+' 輪 · 存活 '+this.logic.alive.size+' 人',960,126,32,'#fef08a');if(this.logic.phase==='answer'||this.logic.phase==='fake')draw.text(g,realSeconds(Math.max(0,this.logic.deadline-this.now),this.ctx.timeScale).toFixed(1)+' 秒',960,170,28)}
}
function clampX(x:number){return Math.max(-3.5,Math.min(3.5,x))}
export default defineGame({gameId:'120-flag-signal',thumbnail:'🚩',instructions:['看大螢幕的旗手，舉起紅旗就按紅色，白旗就按白色。','兩旗同時舉起是假動作，等單一旗號才按。','答錯、搶答或沒答就淘汰；最後存活者勝，45秒到存活者平手。'],controller:{type:'multi-button',buttons:[{id:'red',label:'紅旗',color:'#dc2626'},{id:'white',label:'白旗',color:'#64748b'}]},scoring:{unit:'生存分'},create:ctx=>new Game(ctx)})
