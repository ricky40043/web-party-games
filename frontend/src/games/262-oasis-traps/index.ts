import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"綠洲食人陷阱淘金","搶中心噴出的金幣，跳躍避開刺球。")}
private traps:THREE.Group[]=[];private objects:THREE.Group[]=[];private fountain!:THREE.Mesh
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.spawnMs ?? 280) / 1000);this.arena(14,14,0xd6bd89);cylinder(this.field,5.9,.075,0x8bb594,0,.03,0);cylinder(this.field,1.3,.36,0x78b2c2,0,.16,0);this.fountain=cylinder(this.field,.43,1,0xa0d5da,0,.85,0);for(const q of this.logic.traps){const g=new THREE.Group();this.field.add(g);g.position.set(q.x,.05,q.z);cylinder(g,.7,.5,0x6f8d78,0,.25,0);cylinder(g,.19,1.3,0x7c9c87,0,.95,0);const jaw=new THREE.Group();g.add(jaw);jaw.position.y=1.55;box(jaw,1.25,.38,.8,0x879caf,0,.14,0);box(jaw,1.25,.38,.8,0x879caf,0,-.34,0);for(const x of [-.42,0,.42]){mesh(jaw,new THREE.ConeGeometry(.11,.25,4),mat(0xe7dfcb),x,-.03,.42).rotation.z=Math.PI;mesh(jaw,new THREE.ConeGeometry(.11,.25,4),mat(0xe7dfcb),x,-.17,.42)}this.traps.push(g)}for(const x of [-6.3,6.3])for(const z of [-1,1.5]){cylinder(this.field,.17,3,0xa48861,x,1.5,z);for(let j=0;j<6;j++){const a=j*Math.PI/3;const m=ball(this.field,.73,0x659c79,x+Math.cos(a)*.65,3.05,z+Math.sin(a)*.65);m.scale.set(1.4,.28,.7);m.rotation.y=-a}}for(let j=0;j<36;j++){const g=new THREE.Group();this.field.add(g);const c=cylinder(g,.23,.08,0xf3c96a);c.rotation.x=Math.PI/2;g.userData.coin=c;g.userData.spike=mesh(g,new THREE.IcosahedronGeometry(.3),mat(0x6a7890));this.objects.push(g)}this.characters(.75);this.camPos.set(0,20,23);this.camLook.set(0,.3,0)}
protected renderGame(_dt:number,now:number){this.fountain.scale.y=.7+.3*Math.sin(now*7);for(const [i,g] of this.traps.entries()){g.rotation.y=now*.7+i;g.children[g.children.length-1].rotation.x=.17*Math.sin(now*8+i)}for(const id of this.logic.ids){const p=this.logic.players[id],away=now<this.logic.returnAt[id],h=this.logic.height(id,now);this.actor(id,p.x,away?1+Math.sin((this.logic.returnAt[id]-now)/1.35*Math.PI)*3:.06+h,p.z,now);this.chars.get(id)!.root.visible=!away||this.logic.returnAt[id]-now>.8}this.objects.forEach((g,i)=>{const q=this.logic.items[i];g.visible=!!q;if(q){const t=Math.max(0,Math.min(1,1-(q.at-now)/.7));g.position.set(q.x*t,.15+Math.sin(t*Math.PI)*3,q.z*t);g.rotation.y=now*2;g.userData.coin.visible=q.value>0;g.userData.spike.visible=q.value===0}});this.snapshot(now,{traps:this.logic.traps,items:this.logic.items,returnAt:this.logic.returnAt,stun:this.logic.stun,teamOf:this.logic.teamOf})}
protected status(id:string){return this.now<this.logic.returnAt[id]?'被陷阱拋出｜即將返回':this.now<this.logic.stun[id]?'刺球暈眩':'搶金幣，避開邊緣機械陷阱'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'綠洲噴幣｜四角陷阱會拋出玩家｜隊伍平均分',27)}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"262-oasis-traps",thumbnail:"🌴",instructions:["搶中心噴出的金幣，跳躍避開刺球。","靠近四角陷阱會被拋出，稍後從中心返回。","時間到比較隊伍平均得分。"],controller:{"type":"joystick","actionButton":"跳躍"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
