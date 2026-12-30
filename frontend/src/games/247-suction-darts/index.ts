import { duelLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic,HIT_GUARD} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"吸盤飛鏢圍捕","膠囊手移動閃避。命中後有 0.4 秒保護。")}
private capsule=new THREE.Group();private markers=new Map<string,THREE.Mesh>();private flying:THREE.Group[]=[];private stuck:THREE.Mesh[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.ammoCapacity);this.arena(12,12,0xb4a99d);for(let j=0;j<36;j++){const a=j*Math.PI/18;box(this.field,.18,.85,1,0x7a889a,Math.sin(a)*5.75,.43,Math.cos(a)*5.75).rotation.y=a}this.field.add(this.capsule);cylinder(this.capsule,.58,.17,0x6a889d,0,.12,0);const shell=mesh(this.capsule,new THREE.SphereGeometry(.68,24,16),new THREE.MeshStandardMaterial({color:0xaed9e6,transparent:true,opacity:.3,depthWrite:false}),0,.78,0);shell.scale.y=1.35;this.character(this.logic.solo,this.capsule,0,.2,0).root.scale.setScalar(.65);for(const id of this.logic.crew){const m=mesh(this.field,new THREE.TorusGeometry(.54,.045,8,32),mat(this.ctx.player(id)?.hex??'#f5c76f'));m.rotation.x=Math.PI/2;this.markers.set(id,m)}for(let i=0;i<this.logic.crew.length*this.logic.ammoCapacity;i++){const d=new THREE.Group();this.field.add(d);cylinder(d,.055,.7,0x647e95,0,.35,0);cylinder(d,.25,.1,0xd98179,0,.04,0);this.flying.push(d);this.stuck.push(cylinder(this.field,.33,.15,0xe49b84))}this.camPos.set(0,21,22);this.camLook.set(0,.4,0)}
protected renderGame(_dt:number,now:number){const p=this.logic.players[this.logic.solo];this.capsule.position.set(p.x,.03,p.z);this.faceMove(this.chars.get(this.logic.solo)!,p.dx,p.dz);this.chars.get(this.logic.solo)!.setAnimation(now-p.hit<HIT_GUARD?'hit':'idle');for(const id of this.logic.crew){const q=this.logic.players[id],m=this.markers.get(id)!;m.position.set(q.x,.08,q.z);m.visible=q.ammo>0}this.flying.forEach((m,i)=>{const q=this.logic.darts[i];m.visible=!!q;if(q)m.position.set(q.x,.1+Math.max(0,q.at-now)*6,q.z)});this.stuck.forEach((m,i)=>{const q=this.logic.stuck[i];m.visible=!!q;if(q)m.position.set(q.x,.12,q.z)});this.snapshot(now,{solo:this.logic.solo,darts:this.logic.darts,stuck:this.logic.stuck})}
protected status(id:string){return id===this.logic.solo?'膠囊剩 '+this.logic.players[id].hp+' 命｜避開吸盤':'瞄準膠囊｜剩 '+this.logic.players[id].ammo+' 鏢'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'膠囊剩 '+this.logic.players[this.logic.solo].hp+' 命｜落空飛鏢成為障礙')}
 protected details() { return duelLabels(this.logic, '膠囊手', '攻方') }
 protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"247-suction-darts",thumbnail:"🎯",instructions: ({ ammoCapacity }) => ["膠囊手移動閃避。命中後有 0.4 秒保護。",(ammoCapacity ? `攻方每人 ${ammoCapacity} 鏢，` : "攻方")+"用搖桿瞄準，按鍵投鏢。","落空留下吸盤障礙，命中三次攻方勝。"],controller:{"type":"joystick","actionButton":"投鏢"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
