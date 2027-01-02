import { duelLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {tubePins} from '@/animations/holds'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"雪道刺輪追逃","雪坡追逐｜上加速、下減速、左右轉向")}
 private tubes=new Map<string,THREE.Group>();private ramps:THREE.Mesh[]=[];private stumps:THREE.Group[]=[];private trees:THREE.Group[]=[];private stripes:THREE.Mesh[]=[]
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.finishDistance);box(this.field,9,.28,34,0xe4f1f6,0,-.18,-3);for(const x of [-4.8,4.8])box(this.field,.75,.4,34,0xb2d5e5,x,0,-3);for(let i=0;i<16;i++)this.stripes.push(box(this.field,7.5,.025,.08,0xc1dce9,0,.018,0));for(let j=0;j<this.logic.ramps.length;j++){const m=box(this.field,7.8,.24,1.6,0xa3c5e0);m.rotation.x=.16;this.ramps.push(m)}for(let i=0;i<this.logic.stumps.length;i++){const g=new THREE.Group();this.field.add(g);cylinder(g,.32,.62,0x927054,0,.31,0);cylinder(g,.34,.04,0xd6ba91,0,.64,0);this.stumps.push(g)}for(const x of [-5.8,5.8])for(let i=0;i<9;i++){const g=new THREE.Group();this.field.add(g);g.position.x=x;box(g,.24,1.5,.24,0x8c715b,0,.75,0);for(let j=0;j<3;j++)mesh(g,new THREE.ConeGeometry(.88-j*.18,1.4,7),mat(0x458a86),0,1.25+j*.53,0);this.trees.push(g)}
 this.characters(.7);for(const id of this.logic.ids){const c=this.chars.get(id)!,g=new THREE.Group();c.root.add(g);const m=mesh(g,new THREE.TorusGeometry(.52,.21,10,30),mat(id===this.logic.solo?0xb76153:this.ctx.player(id)?.hex??0x77b5d2),0,.16,0);m.rotation.x=Math.PI/2;if(id===this.logic.solo)for(let j=0;j<10;j++){const a=j*Math.PI/5;const spike=mesh(g,new THREE.ConeGeometry(.105,.38,5),mat(0x697f96),Math.sin(a)*.72,.19,Math.cos(a)*.72);spike.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3(Math.sin(a),0,Math.cos(a)))}this.tubes.set(id,g)}this.camPos.set(0,16,24);this.camLook.set(0,.3,-2)}
 protected renderGame(_dt:number,now:number){const front=Math.max(...this.logic.ids.filter(id=>!this.logic.players[id].out).map(id=>this.logic.players[id].z),0),origin=front-8;for(const id of this.logic.ids){const p=this.logic.players[id],age=this.logic.jump[id]-now,y=age>0?Math.sin(Math.min(1,age/.95)*Math.PI)*1.55:.14;this.actor(id,p.x,y,-(p.z-origin)*.8,now);const c=this.chars.get(id)!;c.root.visible=(!p.out||now-p.hit<.45)&&c.root.position.z<12;if(age>0&&!p.out)c.setAnimation('jump');tubePins(c,.52,.37);this.tubes.get(id)!.rotation.z=-p.dx*.16}this.ramps.forEach((m,i)=>{m.position.set(0,.12,-(this.logic.ramps[i]-origin)*.8);m.visible=Math.abs(m.position.z+3)<17});this.stumps.forEach((m,i)=>{const q=this.logic.stumps[i];m.position.set(q.x,0,-(q.at-origin)*.8);m.visible=Math.abs(m.position.z+3)<17});this.stripes.forEach((m,i)=>m.position.z=((i*2.1+origin*.8)%33.6)-19);this.trees.forEach((m,i)=>m.position.z=((i%9*3.8+origin*.8)%34)-20);this.snapshot(now,{solo:this.logic.solo,ramps:this.logic.ramps,stumps:this.logic.stumps,jump:this.logic.jump})}
 protected status(id:string){const p=this.logic.players[id];return p.out?'雪輪已破':(id===this.logic.solo?'刺輪｜追上對手':'逃生｜躲避刺輪')+'｜'+Math.floor(p.z)+'/'+this.logic.finishDistance+'m'}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'剩餘普通雪輪 '+this.logic.crew.filter(id=>!this.logic.players[id].out).length+'　｜　跳台空中免碰撞',27)}
 protected details() { return duelLabels(this.logic, '刺輪', '逃生隊') }
 protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"209-snow-tube-chase",thumbnail:"🛷",instructions:["所有人沿雪坡前進，搖桿上推加速、下推減速，左右轉向。","單人刺輪靠近對手可刺破雪輪；跳台騰空時不會碰撞。","避開樹樁，任一普通雪輪到終點即逃生隊勝。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
