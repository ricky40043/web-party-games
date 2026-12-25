import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {pinOn} from '@/animations/core/limb-pin'
import {barPins} from '@/animations/holds'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"發條機獸鬥牛","機獸手搖桿瞄準，自動衝刺時只能小幅轉向。")}
private grip!:THREE.Object3D
private bull=new THREE.Group();private warning!:THREE.Mesh
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.aimMs ?? 1200) / 1000);this.arena(14,14,0xd2b783);for(let j=0;j<32;j++){const a=j*Math.PI/16;box(this.field,.24,.9,1.1,0x9d7657,Math.sin(a)*6.65,.44,Math.cos(a)*6.65).rotation.y=a}this.field.add(this.bull);box(this.bull,1.22,.8,1.65,0x61768b,0,.82,0);box(this.bull,.88,.72,.63,0xa2b8c5,0,.91,.9);for(const x of [-.55,.55]){const horn=mesh(this.bull,new THREE.ConeGeometry(.16,.62,7),mat(0xe8c47e),x,1.31,1.03);horn.rotation.z=x>0?-.5:.5;for(const z of [-.55,.55])cylinder(this.bull,.27,.24,0x34465d,x,.32,z).rotation.z=Math.PI/2}for(const x of [-.2,.2])ball(this.bull,.095,0xeebc67,x,1.04,1.23);this.warning=box(this.field,.12,.035,5,0xf2a950);const rider=this.character(this.logic.solo,this.bull,0,1.3,-.2);rider.root.scale.setScalar(.63);cylinder(this.bull,.05,.5,0x34465d,0,1.45,.42);box(this.bull,.66,.09,.09,0xe8c47e,0,1.7,.42);const grip=new THREE.Object3D();this.bull.add(grip);grip.position.set(0,1.7,.42);this.grip=grip;rider.setRole('ride');for(const id of this.logic.crew)this.character(id).root.scale.setScalar(.77);this.camPos.set(0,19,23);this.camLook.set(0,.4,0)}
private dustAt=-Infinity
 protected renderGame(_dt:number,now:number){const p=this.logic.players[this.logic.solo],a=this.logic.angle;this.bull.position.set(p.x,.05,p.z);this.bull.rotation.y=a;if(this.started&&this.logic.charge&&now-this.dustAt>.2){this.dustAt=now;this.particles.spawnDust(p.x-Math.sin(a)*.65,.1,p.z-Math.cos(a)*.65,3)}this.warning.visible=!this.logic.charge;this.warning.position.set(p.x+Math.sin(a)*2.5,.055,p.z+Math.cos(a)*2.5);this.warning.rotation.y=a;const rider=this.chars.get(this.logic.solo)!;rider.setAnimation(this.logic.charge?'attack':'idle');rider.pin({...barPins(this.grip,.24),hips:pinOn(this.bull,{x:0,y:1.38,z:-.18}).at,leftFoot:pinOn(this.bull,{x:.66,y:.78,z:.12}),rightFoot:pinOn(this.bull,{x:-.66,y:.78,z:.12})});for(const id of this.logic.crew){const q=this.logic.players[id];this.actor(id,q.x,.05,q.z,now)}this.snapshot(now,{solo:this.logic.solo,charge:this.logic.charge,angle:a})}
protected status(id:string){return id===this.logic.solo?this.logic.charge?'衝刺中｜只能微調':'瞄準方向｜即將自動衝刺':this.logic.players[id].out?'已淘汰':'避開預警線及機獸'}
protected extraHud(g:CanvasRenderingContext2D){draw.text(g,(this.logic.charge?'衝刺！':'瞄準預警')+'｜逃生者 '+this.logic.crew.filter(id=>!this.logic.players[id].out).length+' 人',960,126,28,'#fef08a')}
protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"230-clockwork-bull",thumbnail:"🐂",instructions:["機獸手搖桿瞄準，自動衝刺時只能小幅轉向。","逃生隊避開預警線與機獸。","時間到仍有逃生者，逃生隊勝。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
