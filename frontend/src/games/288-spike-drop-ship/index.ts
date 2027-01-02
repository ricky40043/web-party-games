import { duelLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"旋翼尖板空降","攻方左右轉動飛船，按鍵落尖板。")}
private ship=new THREE.Group();private plates:THREE.Group[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.dropCooldownMs ?? 1250) / 1000);this.arena(13,13,0x8fa2b4);for(const x of [-6,6])box(this.field,.3,.75,12,0x687c91,x,.38,0);for(const z of [-6,6])box(this.field,12,.75,.3,0x687c91,0,.38,z);this.field.add(this.ship);cylinder(this.ship,1.15,.3,0x829bb8,0,4,0);ball(this.ship,.65,0xaacbd9,0,4.22,0).scale.y=.6;box(this.ship,.45,.17,3.4,0xe0b774,0,3.85,1.7);for(let j=0;j<this.logic.maxPlates;j++){const g=new THREE.Group();this.field.add(g);box(g,.94,.22,6,0x8b99aa,0,.2,3);for(let k=0;k<12;k++)mesh(g,new THREE.ConeGeometry(.18,.45,5),mat(0xe1bc80),0,.6,k*.48+.3);this.plates.push(g)}this.characters(.78);this.camPos.set(0,21,24);this.camLook.set(0,.8,0)}
private landedFx=new Set<number>()
 protected renderGame(_dt:number,now:number){this.ship.rotation.y=this.logic.angle;for(const id of this.logic.crew){const p=this.logic.players[id];this.actor(id,p.x,.05,p.z,now)}this.actor(this.logic.solo,0,4.5,0,now);this.plates.forEach((g,i)=>{const q=this.logic.plates[i];g.visible=!!q;if(q){g.rotation.y=q.angle;g.scale.z=q.length/6;g.position.y=q.done?0:Math.max(0,q.at-now)*5;if(this.started&&q.done&&!this.landedFx.has(i)){this.landedFx.add(i);const v=g.getWorldPosition(new THREE.Vector3());this.particles.spawnDust(v.x,.1,v.z,10);this.particles.spawnSparks(v.x,.2,v.z,0xffbb7e,7)}g.children.forEach((m,j)=>{if(j>0)m.visible=q.done||j%2===0})}});this.snapshot(now,{solo:this.logic.solo,angle:this.logic.angle,plates:this.logic.plates})}
protected status(id:string){return id===this.logic.solo?'轉動飛船｜按投放尖板':this.logic.players[id].out?'已淘汰':'避開即將落下的尖板'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'空降尖板會留下障礙｜逃生方存活至時間結束')}
 protected details() { return duelLabels(this.logic, '攻方', '逃生方') }
 protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"288-spike-drop-ship",thumbnail:"🛸",instructions:["攻方左右轉動飛船，按鍵落尖板。","逃生方躲避尖板落點及障礙。","全員被擊中攻方勝，否則逃生方勝。"],controller:{"type":"joystick","actionButton":"投放"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
