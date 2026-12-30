import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"冰球守門攻防","搖桿溜冰，靠近冰球自動控球。")}
private puckMesh!:THREE.Mesh;private guards:THREE.Group[]=[];private sticks=new Map<string,THREE.Group>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration, this.ctx.options?.shotPower);this.arena(14,14,0xc3dfeb);for(const x of [-6.25,6.25])box(this.field,.2,.65,13,0x7f9bb3,x,.3,0);for(const z of [-6.25,6.25])for(const x of [-4.2,4.2])box(this.field,4.65,.65,.2,0x7f9bb3,x,.3,z);for(const z of [-2,0,2])box(this.field,12,.025,.07,z===0?0xd88b84:0x83b4d6,0,.05,z);for(const z of [-6,6]){for(const x of [-1.9,1.9])cylinder(this.field,.08,1.5,0xc97575,x,.75,z);box(this.field,3.95,.13,.13,0xc97575,0,1.5,z);for(let j=0;j<10;j++)box(this.field,.03,1.5,.03,0xd4e2e7,(j-4.5)*.41,.75,z+Math.sign(z)*.5)}for(let s=0;s<2;s++){const g=new THREE.Group();this.field.add(g);box(g,.86,1,.48,0x8397aa,0,.57,0);ball(g,.3,0xb9c9d4,0,1.28,0);box(g,1.2,.2,.4,0xd5b47d,0,.22,0);this.guards.push(g)}this.puckMesh=cylinder(this.field,.24,.105,0x344359);this.characters(.78);for(const id of this.logic.ids){const c=this.chars.get(id)!,g=new THREE.Group();c.root.add(g);g.position.set(.4,.52,.27);box(g,.075,.85,.075,0x9e7652,0,.2,0).rotation.z=.55;box(g,.42,.08,.1,0x7d94aa,.32,-.16,0);this.sticks.set(id,g);c.hold(g,{aimed:true,grip:new THREE.Vector3(-.2,.5,0),both:true})}this.camPos.set(0,20,23);this.camLook.set(0,.35,0)}
private goalFx=[0,0]
 protected renderGame(_dt:number,now:number){for(let s=0;s<2;s++){if(this.started&&this.logic.points[s]>this.goalFx[s]){const v=this.puckMesh.getWorldPosition(new THREE.Vector3());this.particles.spawnConfetti(v.x,1.5,v.z,20);this.particles.spawnSparks(v.x,.3,v.z,0xccefff,8)}this.goalFx[s]=this.logic.points[s]}const b=this.logic.puck;this.puckMesh.position.set(b.x,.12,b.z);this.guards.forEach((g,s)=>g.position.set(this.logic.goalies[s],.04,s===0?-5.45:5.45));for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,.06,p.z,now);this.sticks.get(id)!.rotation.y=now-p.last<.23?-.8*Math.sin(Math.max(0,now-p.last)/.23*Math.PI):0}this.snapshot(now,{puck:b,owner:this.logic.owner,goalies:this.logic.goalies,points:this.logic.points,teamOf:this.logic.teamOf})}
protected status(id:string){return this.logic.owner===id?'持球｜朝球門強射、橫推傳球':'靠近冰球或敵方持球者'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'紅 '+this.logic.points[0]+' ： '+this.logic.points[1]+' 藍｜守門員會移動攔截')}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"270-goalie-ice-hockey",thumbnail:"🏒",instructions:["搖桿溜冰，靠近冰球自動控球。","按鍵射門或搶球，橫推傳球、朝對方球門推就能強射。","避開AI守門員，進球最多勝。"],controller:{"type":"joystick","actionButton":"射門／搶球"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
