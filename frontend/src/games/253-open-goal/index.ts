import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"無門將足球賽","靠近足球自動持球。")}
private football!:THREE.Group;private markers=new Map<string,THREE.Mesh>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.goalLimit);this.arena(14,14,0x72a783);for(let i=0;i<6;i++)box(this.field,12,.025,2,i%2?0x80b38e:0x6fa37f,0,.03,i*2-5);for(const x of [-6,6])box(this.field,.07,.035,12,0xf6f1dc,x,.055,0);for(const z of [-6,0,6])box(this.field,12,.035,.07,0xf6f1dc,0,.055,z);const circle=mesh(this.field,new THREE.TorusGeometry(1.4,.035,6,48),mat(0xf6f1dc));circle.rotation.x=Math.PI/2;circle.position.y=.065;for(const z of [-6,6]){for(const x of [-1.85,1.85])cylinder(this.field,.075,2,0xf4eee1,x,1,z);box(this.field,3.85,.14,.14,0xf4eee1,0,2,z);for(let i=0;i<9;i++)box(this.field,.025,2,.025,0xbacbd2,(i-4)*.45,1,z+Math.sign(z)*.65);for(let i=0;i<5;i++)box(this.field,3.7,.025,.025,0xbacbd2,0,i*.45,z+Math.sign(z)*.65)}this.football=new THREE.Group();this.field.add(this.football);ball(this.football,.28,0xf5f1df,0,.3,0);for(let j=0;j<6;j++){const a=j*Math.PI/3;const m=mesh(this.football,new THREE.DodecahedronGeometry(.105),mat(0x46556a),Math.sin(a)*.23,.3,Math.cos(a)*.23);m.rotation.y=a}this.characters(.76);for(const id of this.logic.ids){const m=mesh(this.field,new THREE.TorusGeometry(.45,.04,6,24),mat(this.logic.teamOf[id]===0?0xea8c7c:0x7ebce6));m.rotation.x=Math.PI/2;this.markers.set(id,m)}this.camPos.set(0,20,23);this.camLook.set(0,.3,0)}
private goalFx=[0,0]
 protected renderGame(_dt:number,now:number){for(let s=0;s<2;s++){if(this.started&&this.logic.goals[s]>this.goalFx[s]){const v=this.football.getWorldPosition(new THREE.Vector3());this.particles.spawnConfetti(v.x,1.8,v.z,24)}this.goalFx[s]=this.logic.goals[s]}const b=this.logic.ball;this.football.position.set(b.x,.04,b.z);this.football.rotation.y+=Math.hypot(b.vx,b.vz)*.08;for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,.05,p.z,now);const m=this.markers.get(id)!;m.position.set(p.x,.065,p.z);m.scale.setScalar(this.logic.owner===id?1.25:1)}this.snapshot(now,{ball:b,owner:this.logic.owner,goals:this.logic.goals,teamOf:this.logic.teamOf})}
protected status(id:string){return this.logic.owner===id?'持球｜瞄準球門踢球':this.logic.owner&&this.logic.teamOf[this.logic.owner]!==this.logic.teamOf[id]?'靠近持球者搶球':'移動接球'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'紅隊 '+this.logic.goals[0]+'　：　'+this.logic.goals[1]+' 藍隊｜無門將',30)}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"253-open-goal",thumbnail:"⚽",instructions:["靠近足球自動持球。","按鍵沿面向射門，靠近持球敵人按鍵搶球。","無門將，進入球門得1分。"],controller:{"type":"joystick","actionButton":"踢球／搶球"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
