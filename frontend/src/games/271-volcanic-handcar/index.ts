import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {barPins} from '@/animations/holds'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"火山手搖軌道競速","連按加速，左右搖桿平衡手搖車。")}
private rigs:{rail:THREE.Mesh[];ties:THREE.Mesh[];cart:THREE.Group;lever:THREE.Group;indicator:THREE.Mesh}[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.finishDistance);for(let s=0;s<2;s++){const root=new THREE.Group();root.position.x=s===0?-4.9:4.9;this.field.add(root);box(root,9,.25,14,0x665970,0,-.4,0);for(const x of [-4,4])for(let j=0;j<7;j++){const m=mesh(root,new THREE.DodecahedronGeometry(.68),mat(0x7c6c72),x,.3,-6+j*2);m.scale.y=1.6}const rail:THREE.Mesh[]=[],ties:THREE.Mesh[]=[];for(let j=0;j<28;j++){ties.push(box(root,2.7,.14,.27,0x927455));for(let k=0;k<2;k++)rail.push(box(root,.11,.11,.54,0xb1bcc6))}const cart=new THREE.Group();root.add(cart);box(cart,2.15,.27,2.5,s===0?0xe08c7a:0x83b7d9,0,.48,0);for(const x of [-.95,.95])for(const z of [-.65,.65])cylinder(cart,.29,.18,0x4b586d,x,.29,z).rotation.z=Math.PI/2;cylinder(cart,.13,.82,0x8593a7,0,.95,0);const lever=new THREE.Group();cart.add(lever);lever.position.y=1.36;box(lever,.1,.11,1,0xd0b37e);for(const z of [-.48,.48])box(lever,1.3,.11,.12,0x9e7a58,0,0,z);for(const [i,id] of this.logic.members[s].entries()){const end=i%2===0?1:-1,mates=this.logic.members[s].filter((_,j)=>j%2===i%2).length,x=mates>1?(Math.floor(i/2)-.5)*.74:0;const c=this.character(id,cart,x,.61,end*.92);c.root.scale.setScalar(.62);c.setFacing(end>0?Math.PI:0);const grip=new THREE.Object3D();lever.add(grip);grip.position.set(x,0,end*.48);grip.rotation.y=end>0?Math.PI:0;this.grips.set(id,grip)};const indicator=box(root,1.8,.12,.2,0xe7c775,0,.12,4.5);this.rigs.push({rail,ties,cart,lever,indicator})}this.camPos.set(0,19,24);this.camLook.set(0,.4,0)}
private grips=new Map<string,THREE.Object3D>()
private derailFx=new Set<number>()
 protected renderGame(_dt:number,now:number){for(let s=0;s<2;s++){const q=this.logic.cars[s],r=this.rigs[s],base=q.distance;const offset=(d:number)=>Math.sin(d*.11)*1.4;for(let j=0;j<28;j++){const d=base+(j-8)*.5,x=offset(d)-offset(base),z=2-(j-8)*.5;r.ties[j].position.set(x,.05,z);for(let k=0;k<2;k++)r.rail[j*2+k].position.set(x+(k?1:-1),.18,z)}r.cart.position.set(q.out?q.lean*2:0,q.out?-1:.19,2);r.cart.rotation.z=q.lean*.65;if(this.started&&q.out&&!this.derailFx.has(s)){this.derailFx.add(s);const v=r.cart.getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y+.5,v.z,0xffb16c,18);this.particles.spawnDust(v.x,v.y,v.z,8)}r.lever.rotation.x=Math.sin(now*(2+q.speed))*Math.min(.55,q.speed*.09);r.indicator.scale.x=Math.max(.1,Math.min(1,Math.abs(q.lean)));(r.indicator.material as THREE.MeshStandardMaterial).color.setHex(Math.abs(q.lean)>.75?0xe37e76:0x85c8a5);for(const id of this.logic.members[s]){const c=this.chars.get(id)!;c.setAnimation(now-this.logic.players[id].last<.2?'attack':'idle');c.stepUp(.86,.61);c.pin(barPins(this.grips.get(id)!,.15))}}this.snapshot(now,{cars:this.logic.cars,teamOf:this.logic.teamOf})}
protected status(id:string){const q=this.logic.cars[this.logic.teamOf[id]];return q.out?'脫軌淘汰':'傾斜 '+q.lean.toFixed(2)+'｜速度 '+q.speed.toFixed(1)+'｜下推煞車'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'紅 '+Math.round(this.logic.cars[0].distance)+'m｜藍 '+Math.round(this.logic.cars[1].distance)+'m｜終點 '+this.logic.finishDistance+'m')}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"271-volcanic-handcar",thumbnail:"🚃",instructions:["連按加速，左右搖桿平衡手搖車。","彎道離心力會使車傾斜，下推煞車。","太斜會脫軌，先到終點的隊伍獲勝。"],controller:{"type":"joystick","actionButton":"加速"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
