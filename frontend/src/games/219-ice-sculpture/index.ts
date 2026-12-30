import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {pinOn} from '@/animations/core/limb-pin'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"刨冰高塔接力","每人有固定份數的冰料。")}
private rigs:{bowl:THREE.Group;ice:THREE.Mesh;flakes:THREE.Mesh[]}[]=[];private machines=new Map<string,THREE.Group>();private cranks=new Map<string,THREE.Group>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.stockPerPlayer);for(let side=0;side<2;side++){const root=new THREE.Group();root.position.x=side===0?-4.6:4.6;this.field.add(root);box(root,8,.28,8,0xa5c8da,0,-.14,0);box(root,7.2,.10,.28,0x637f9b,0,.12,1.7);const bowl=new THREE.Group();root.add(bowl);bowl.position.z=1.7;cylinder(bowl,.78,.3,0xe3e9ed,0,.17,0);cylinder(bowl,.89,.12,0xf8f3df,0,.37,0);const ice=mesh(bowl,new THREE.ConeGeometry(.76,1,16),mat(0xf1f8fa),0,.4,0);const flakes=Array.from({length:24},()=>ball(root,.065,0xeef9fb));this.rigs.push({bowl,ice,flakes});for(const id of this.logic.members[side]){const x=this.logic.nozzle(id),g=new THREE.Group();root.add(g);g.position.set(x,0,1.7);box(g,.8,.28,.84,0x657a94,0,2.75,0);box(g,.44,.75,.44,0xb9e1eb,0,3.23,0);cylinder(g,.19,.44,0x6e8ba8,0,2.48,0);const crank=new THREE.Group();g.add(crank);crank.position.set(.5,2.12,-.1);box(g,.12,.75,.16,0x657a94,.42,2.4,-.1);cylinder(crank,.3,.08,0xf1bd6a,0,0,0).rotation.z=Math.PI/2;cylinder(crank,.055,.3,0x8a4b2a,.17,.22,0).rotation.z=Math.PI/2;this.cranks.set(id,crank);
/* a step puts the operator at crank height, right behind the machine */box(root,1.05,.6,.95,0x4f6b88,x,.3,.72);box(root,1.1,.08,1,0xe8c98b,x,.64,.72);this.machines.set(id,g);this.character(id,root,x,.68,.95).root.scale.setScalar(.65)}}this.camPos.set(0,13,24);this.camLook.set(0,1.6,0)}
private iceFx=[0,0]
 protected renderGame(_dt:number,now:number){for(let s=0;s<2;s++){const r=this.rigs[s],h=.07+this.logic.height(s)*.17;r.bowl.position.x=this.logic.bowls[s];r.ice.scale.y=h;r.ice.position.y=.43+h/2;const height=this.logic.height(s);if(this.started&&height>this.iceFx[s]){const v=r.ice.getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y+h/2,v.z,0xe1f7ff,5)}this.iceFx[s]=height;const fx=this.logic.caught.filter(q=>this.logic.teamOf[q.id]===s);r.flakes.forEach((m,i)=>{const q=fx[Math.floor(i/4)];m.visible=!!q;if(q){const t=(now-q.at)/.6;m.position.set(this.logic.nozzle(q.id)+Math.sin(i*2)*.13,2.25-t*1.85,1.7+Math.cos(i)*.13)}})}for(const id of this.logic.ids){const p=this.logic.players[id];const crank=this.cranks.get(id)!,c=this.chars.get(id)!,turning=now-p.last<.35;if(turning)crank.rotation.x=(now-p.last)/.35*Math.PI*2;c.setAnimation('idle');c.pin({leftHand:pinOn(crank,{x:.2,y:.22,z:0},{fingers:{x:0,y:0,z:1},palm:{x:0,y:-1,z:0}})});this.machines.get(id)!.rotation.z=now-p.last<.25?.04*Math.sin(now*35):0}this.snapshot(now,{teamOf:this.logic.teamOf,bowls:this.logic.bowls,stock:this.logic.stock,nozzles:Object.fromEntries(this.logic.ids.map(id=>[id,this.logic.nozzle(id)]))})}
protected status(id:string){return (Math.abs(this.logic.bowls[this.logic.teamOf[id]]-this.logic.nozzle(id))<.77?'碗在下方！':'等待接冰碗')+'｜剩 '+this.logic.stock[id]+' 份'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'紅隊 '+this.logic.height(0).toFixed(1)+'　｜　藍隊 '+this.logic.height(1).toFixed(1))}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"219-ice-sculpture",thumbnail:"🍧",instructions:["每人有固定份數的冰料。","接冰碗在下方時按刨冰。","沒接到會浪費，塔最高隊伍勝。"],controller:{"type":"joystick","actionButton":"刨冰"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
