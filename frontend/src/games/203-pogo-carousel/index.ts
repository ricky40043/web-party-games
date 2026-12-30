import { duelLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {pinOn} from '@/animations/core/limb-pin'
import {barPins} from '@/animations/holds'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"旋盤彈跳避洞","旋轉圓盤｜落地避洞")}
 private disk=new THREE.Group()
 private pogo=new Map<string,{shaft:THREE.Group;bar:THREE.Group}>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.bounceMs ?? 900) / 1000);this.field.add(this.disk);const shape=new THREE.Shape();shape.absarc(0,0,5.9,0,Math.PI*2,false);for(const h of this.logic.holes){const hole=new THREE.Path();hole.absarc(h.x,-h.z,h.r,0,Math.PI*2,true);shape.holes.push(hole)}const surface=mesh(this.disk,new THREE.ExtrudeGeometry(shape,{depth:.35,bevelEnabled:false,curveSegments:32}),mat(0x7d9bab));surface.rotation.x=-Math.PI/2;surface.position.y=-.34;for(const h of this.logic.holes){const ring=mesh(this.disk,new THREE.TorusGeometry(h.r,.055,8,40),mat(0xf8c26a),h.x,.04,h.z);ring.rotation.x=Math.PI/2}for(let i=0;i<32;i++){const a=i*Math.PI/16;const tooth=box(this.disk,.52,.33,.38,0x536e8b,Math.cos(a)*5.95,-.12,Math.sin(a)*5.95);tooth.rotation.y=-a}cylinder(this.field,1.1,1.6,0x53667d,0,-1.1,0);box(this.field,3.2,.5,1.6,0x788aa1,0,.15,7);this.characters(.75);for(const id of this.logic.crew){const c=this.chars.get(id)!;const shaft=new THREE.Group();c.gear.add(shaft);shaft.position.set(0,-.7,.2);cylinder(shaft,.055,1,0xf3c667,0,.5,0);const bar=new THREE.Group();c.gear.add(bar);bar.position.set(0,.95,.2);box(bar,.62,.07,.07,0x466077,0,0,0);box(c.gear,.62,.09,.2,0x466077,0,-.06,.14);this.pogo.set(id,{shaft,bar})}this.camPos.set(0,20,24);this.camLook.set(0,0,0)}
 protected renderGame(_dt:number,now:number){this.disk.rotation.y=-this.logic.angle;for(const id of this.logic.ids){const p=this.logic.players[id];if(id===this.logic.solo){this.actor(id,0,.42,7,now);continue}const f=Math.min(1,Math.max(0,1-(this.logic.landing[id]-now)/this.logic.bounceMs));this.actor(id,p.x,p.out?-Math.min(2.2,(now-p.hit)*4):.7+Math.sin(f*Math.PI)*1.15,p.z,now);const c=this.chars.get(id)!,g=this.pogo.get(id)!,y=Math.min(1,(c.shoulderHeight??1)/.75*.76);g.bar.position.y+=(y-g.bar.position.y)*.08;g.shaft.scale.y=.7+g.bar.position.y;if(p.out)c.pin(null);else{c.setAnimation('jump');c.pin({...barPins(g.bar,.2),leftFoot:pinOn(c.gear,{x:.19,y:0,z:.14}),rightFoot:pinOn(c.gear,{x:-.19,y:0,z:.14})})}}this.snapshot(now,{solo:this.logic.solo,holes:this.logic.holes.map(h=>this.logic.world(h)),landing:this.logic.landing,angle:this.logic.angle})}
 protected status(id:string){return id===this.logic.solo?'左右轉動盤面':this.logic.players[id].out?'已掉落':'自動彈跳｜落地避洞'}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'彈跳中可移動｜剩餘 '+this.logic.crew.filter(id=>!this.logic.players[id].out).length+' 名')}
 protected details() { return duelLabels(this.logic, '轉盤手', '彈跳隊') }
 protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"203-pogo-carousel",thumbnail:"🌀",instructions:["單人左右推搖桿旋轉平台，讓洞移向對手。","其他人自動彈跳，利用搖桿在空中移動；落地時不可位於洞口或平台外。","30秒內全員淘汰單人勝；至少一人存活則團隊勝。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
