import { duelLabels } from '../result-labels'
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
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.aimMs ?? 1200) / 1000);this.arena(14,14,0xd2b783);for(let j=0;j<32;j++){const a=j*Math.PI/16;box(this.field,.24,.9,1.1,0x9d7657,Math.sin(a)*6.65,.44,Math.cos(a)*6.65).rotation.y=a}this.field.add(this.bull);this.buildBull();this.warning=box(this.field,.12,.035,5,0xf2a950);const rider=this.character(this.logic.solo,this.bull,0,1.3,-.2);rider.root.scale.setScalar(.63);cylinder(this.bull,.05,.5,0x34465d,0,1.45,.42);box(this.bull,.66,.09,.09,0xe8c47e,0,1.7,.42);const grip=new THREE.Object3D();this.bull.add(grip);grip.position.set(0,1.7,.42);this.grip=grip;rider.setRole('ride');for(const id of this.logic.crew)this.character(id).root.scale.setScalar(.77);this.camPos.set(0,19,23);this.camLook.set(0,.4,0)}
private windKey=new THREE.Group()
/** Riveted boiler body, brass head with horns and nose ring, four hoofed legs, and a wind-up key that turns. */
private buildBull(){const g=this.bull
 const steel=new THREE.MeshStandardMaterial({color:0x4f6f8f,roughness:.38,metalness:.55}),brass=new THREE.MeshStandardMaterial({color:0xe0a94a,roughness:.3,metalness:.7}),dark=new THREE.MeshStandardMaterial({color:0x2b3648,roughness:.5,metalness:.4})
 const body=mesh(g,new THREE.CapsuleGeometry(.56,.75,8,20),steel,0,.86,-.05);body.rotation.x=Math.PI/2
 for(const z of [-.42,.32]){const band=mesh(g,new THREE.TorusGeometry(.565,.05,8,28),brass,0,.86,z);for(let k=0;k<10;k++){const a=k*Math.PI/5;ball(g,.035,0xfff1c9,Math.cos(a)*.6,.86+Math.sin(a)*.6,z)}band.castShadow=true}
 const head=mesh(g,new THREE.SphereGeometry(.42,18,14),brass,0,1.02,.86);head.scale.set(1,.95,.95)
 const snout=mesh(g,new THREE.SphereGeometry(.27,16,12),steel,0,.86,1.2);snout.scale.set(1.1,.8,.8)
 for(const x of [-.1,.1])ball(g,.045,0x1f2937,x,.9,1.4)
 mesh(g,new THREE.TorusGeometry(.11,.026,8,18),brass,0,.72,1.4)
 for(const s of [-1,1]){
  const eye=mesh(g,new THREE.SphereGeometry(.085,12,10),new THREE.MeshStandardMaterial({color:0xff5a36,emissive:0xff3b1a,emissiveIntensity:1.2}),s*.2,1.14,1.2);eye.castShadow=false
  const horn=mesh(g,new THREE.TorusGeometry(.32,.07,8,16,Math.PI*.6),mat(0xfff3d6),s*.38,1.5,.86);horn.rotation.set(0,s>0?0:Math.PI,-1.35)
  const ear=mesh(g,new THREE.ConeGeometry(.1,.28,8),steel,s*.5,1.12,.74);ear.rotation.z=-s*1.75
  for(const z of [-.55,.5]){mesh(g,new THREE.CylinderGeometry(.15,.11,.5,10),steel,s*.42,.42,z);mesh(g,new THREE.CylinderGeometry(.14,.18,.2,10),dark,s*.42,.1,z);mesh(g,new THREE.SphereGeometry(.17,12,10),brass,s*.44,.64,z)}
 }
 this.windKey.position.set(0,1.02,-1.02);g.add(this.windKey)
 const stem=mesh(this.windKey,new THREE.CylinderGeometry(.05,.05,.4,8),brass,0,0,0);stem.rotation.x=Math.PI/2
 for(const s of [-1,1])mesh(this.windKey,new THREE.TorusGeometry(.17,.05,8,18),brass,s*.19,0,-.2)
}
private dustAt=-Infinity
 protected renderGame(_dt:number,now:number){const p=this.logic.players[this.logic.solo],a=this.logic.angle;this.bull.position.set(p.x,.05,p.z);this.bull.rotation.y=a;this.windKey.rotation.z=now*(this.logic.charge?14:2.5);if(this.started&&this.logic.charge&&now-this.dustAt>.2){this.dustAt=now;this.particles.spawnDust(p.x-Math.sin(a)*.65,.1,p.z-Math.cos(a)*.65,3)}this.warning.visible=!this.logic.charge;this.warning.position.set(p.x+Math.sin(a)*2.5,.055,p.z+Math.cos(a)*2.5);this.warning.rotation.y=a;const rider=this.chars.get(this.logic.solo)!;rider.setAnimation(this.logic.charge?'attack':'idle');rider.pin({...barPins(this.grip,.24),hips:pinOn(this.bull,{x:0,y:1.38,z:-.18}).at,leftFoot:pinOn(this.bull,{x:.66,y:.78,z:.12}),rightFoot:pinOn(this.bull,{x:-.66,y:.78,z:.12})});for(const id of this.logic.crew){const q=this.logic.players[id];this.actor(id,q.x,.05,q.z,now)}this.snapshot(now,{solo:this.logic.solo,charge:this.logic.charge,angle:a})}
protected status(id:string){return id===this.logic.solo?this.logic.charge?'衝刺中｜只能微調':'瞄準方向｜即將自動衝刺':this.logic.players[id].out?'已淘汰':'避開預警線及機獸'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,(this.logic.charge?'衝刺！':'瞄準預警')+'｜逃生者 '+this.logic.crew.filter(id=>!this.logic.players[id].out).length+' 人')}
 protected details() { return duelLabels(this.logic, '機獸手', '逃生隊') }
 protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"230-clockwork-bull",thumbnail:"🐂",instructions:["機獸手搖桿瞄準，自動衝刺時只能小幅轉向。","逃生隊避開預警線與機獸。","時間到仍有逃生者，逃生隊勝。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
