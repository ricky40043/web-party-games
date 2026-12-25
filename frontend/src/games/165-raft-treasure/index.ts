import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,mesh,mat,cylinder} from '@/sdk/expansion-round'
import {pinOn} from '@/animations/core/limb-pin'
import {stickPin} from '@/animations/holds'
import {Logic} from './logic'
type TeamId='red'|'blue'
class Game extends ExpansionRound{
 private logic!:Logic;private rafts=new Map<TeamId,THREE.Group>();private items:{g:THREE.Group;coin:THREE.Mesh;bag:THREE.Group;hammer:THREE.Group}[]=[]
 constructor(ctx:GameContext){super(ctx,'雙槳木筏淘金','共用木筏｜搖桿方向＋連打划槳')}
 private paddles=new Map<string,{paddle:THREE.Group;side:number}>()
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.coinIntervalMs ?? 640) / 1000);mesh(this.field,new THREE.CylinderGeometry(9.2,9.2,.35,64),mat(0x2b9ac3),0,-.22,0);cylinder(this.field,1.88,.52,0xd0b278,0,.12,0);cylinder(this.field,1.65,.08,0x73b66c,0,.42,0);cylinder(this.field,.18,2.4,0x8b6947,0,1.5,0);for(let i=0;i<6;i++){const a=i*Math.PI/3;const f=ball(this.field,.73,0x5a9c66,Math.cos(a)*.5,2.8,Math.sin(a)*.5);f.scale.y=.45}const edge=mesh(this.field,new THREE.TorusGeometry(8.8,.055,5,64),mat(0x97e3f1),0,.01,0);edge.rotation.x=Math.PI/2
 for(const [i,t] of (['red','blue'] as const).entries()){const g=new THREE.Group();this.field.add(g);const color=i===0?0xf45e78:0x438feb;for(let j=0;j<5;j++){const log=cylinder(g,.23,2.3,0x9d704a,(j-2)*.4,.21,0);log.rotation.x=Math.PI/2}box(g,1.96,.16,2.14,color,0,.42,0);const members=this.logic.rafts[t].members;for(const [j,id] of members.entries()){const c=this.character(id,g,(j%2-.5)*.86,.5,(Math.floor(j/2)-(Math.ceil(members.length/2)-1)/2)*.8);c.root.scale.setScalar(.53);c.setFacing(0);const paddle=new THREE.Group(),side=j%2?1:-1;c.gear.add(paddle);paddle.position.set(side*.34,.72,.36);paddle.rotation.z=side*.5;box(paddle,.07,1.7,.07,0xc69966,0,-.3,0);box(paddle,.09,.5,.3,0xdfb780,0,-1.2,0);this.paddles.set(id,{paddle,side})}this.rafts.set(t,g)}
 for(let i=0;i<14;i++){const g=new THREE.Group();this.field.add(g);const coin=cylinder(g,.26,.11,0xfacc15,0,.2,0);const bag=new THREE.Group();g.add(bag);ball(bag,.33,0xf5b62d,0,.26,0);cylinder(bag,.14,.15,0x9c6a2d,0,.55,0);const hammer=new THREE.Group();g.add(hammer);cylinder(hammer,.07,.7,0x92623f,0,.35,0);box(hammer,.7,.29,.34,0x4b5563,0,.75,0);this.items.push({g,coin,bag,hammer})}this.camPos.set(0,24,24);this.camLook.set(0,.1,0)}
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.axis(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y));if(i.inputType==='press'&&this.logic.press(i.playerId,this.now))this.ctx.audio.tick()}
 protected simulate(dt:number,now:number){this.logic.step(dt,now)}
 protected disconnect(id:string){this.logic.axis(id,0,0)}
 private wakeAt=new Map<string,number>()
 protected renderGame(dt:number,now:number){for(const [team,g] of this.rafts){const r=this.logic.rafts[team];g.position.set(r.x,.04+Math.sin(now*5)*.045,r.y);if(this.started&&Math.hypot(r.vx,r.vy)>.8&&now-(this.wakeAt.get(team)??-Infinity)>.23){this.wakeAt.set(team,now);this.particles.spawnSparks(r.x-r.vx*.13,.1,r.y-r.vy*.13,0xbceef9,3)}if(Math.hypot(r.vx,r.vy)>.15){const a=Math.atan2(r.vx,r.vy);g.rotation.y+=Math.atan2(Math.sin(a-g.rotation.y),Math.cos(a-g.rotation.y))*Math.min(1,dt*8)}for(const id of r.members){const c=this.chars.get(id)!,{paddle,side}=this.paddles.get(id)!,t=now-this.logic.players[id].last;c.setAnimation(now<r.stunUntil?'hit':t<.17?'attack':'idle');paddle.rotation.x=t<.4?-.75*Math.sin(t/.4*Math.PI*2):0;c.pin({leftHand:stickPin(paddle,side>0?-.12:.42,'left'),rightHand:stickPin(paddle,side>0?.42:-.12),hips:pinOn(c.gear,{x:0,y:.34,z:-.1}).at,leftFoot:pinOn(c.gear,{x:.16,y:.04,z:.62}),rightFoot:pinOn(c.gear,{x:-.16,y:.04,z:.62})})}}
 this.items.forEach((m,i)=>{const o=this.logic.items[i];m.g.visible=!!o;if(o){m.g.position.set(o.x,.08+Math.max(0,o.at-now)*5,o.y);m.g.rotation.y=now*1.9;m.coin.visible=o.kind==='coin';m.bag.visible=o.kind==='bag';m.hammer.visible=o.kind==='hammer'}})
 this.engine.canvas.dataset.previewRaft=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),rafts:this.logic.rafts,items:this.logic.items,now})}
 protected scores(){return this.logic.scores()}
 protected teams(){return this.logic.teamOf}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>[p.id,this.logic.rafts[this.logic.teamOf[p.id]].score+' 金幣']))}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'紅隊 '+this.logic.rafts.red.score+' ｜ 藍隊 '+this.logic.rafts.blue.score+' ｜ 金幣1 / 錢袋5',960,126,28,'#fef08a')}
}
export default defineGame({gameId:"165-raft-treasure",thumbnail:"🛶",instructions:["搖桿決定方向，連按划槳鍵推動共用木筏，隊員方向相反會抵消。","追逐水面落下的金幣1分、錢袋5分；槌子使木筏暈眩。","每隊共享得分及動力補正，30秒收集最多者勝。"],controller:{"type":"joystick","actionButton":"划槳"},scoring:{unit:"團隊分"},create:ctx=>new Game(ctx)})
