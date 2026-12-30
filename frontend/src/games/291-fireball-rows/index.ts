import { survivalLabel } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"三列火球跳躍","看準左右兩端飛來的火球跳躍。")}
private fires:THREE.Group[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.fireballIntervalPercent);box(this.field,15,.25,11,0xd17d5b,0,-.9,0);for(const z of [-3,0,3]){box(this.field,12,.4,1.75,0x998a80,0,-.2,z);for(let x=-5.5;x<=5.5;x++)box(this.field,.85,.08,1.6,0xb5a394,x,.04,z);for(const x of [-6.2,6.2]){box(this.field,.8,1.25,1.7,0x61778d,x,.63,z);cylinder(this.field,.4,.75,0xa8b6bf,x,1.1,z).rotation.z=Math.PI/2}}for(let j=0;j<40;j++){const g=new THREE.Group();this.field.add(g);ball(g,.9,0xe5915d);ball(g,.63,0xffce7c);for(let i=0;i<3;i++){const m=mesh(g,new THREE.ConeGeometry(.4,.9,6),mat(0xe8a766),(i-1)*.37,.55,0);m.rotation.z=(i-1)*.4}this.fires.push(g)}this.characters(.8);this.camPos.set(0,19,24);this.camLook.set(0,.35,0)}
protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id],h=this.logic.height(id,now);this.actor(id,p.x,p.out?-.8:.08+h,p.z,now);if(h>.1&&!p.out)this.chars.get(id)!.setAnimation('jump')}this.fires.forEach((g,i)=>{const q=this.logic.balls[i];g.visible=!!q;if(q){g.position.set(q.x,q.r+.1,q.z);g.scale.setScalar(q.r);g.rotation.z=now*q.v*.9}});this.snapshot(now,{balls:this.logic.balls,jump:this.logic.jump})}
 protected details() {
  return Object.fromEntries(Object.entries(this.logic.players).map(([id, p]) => [id, survivalLabel(p.out ? p.score : null)]))
 }
protected status(id:string){return this.logic.players[id].out?'已淘汰':'固定站位｜看準兩端火球跳躍'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'三列火球｜對向碰撞會抵消｜後段加速與大型火球',27)}

}
export default defineGame({gameId:"291-fireball-rows",thumbnail:"🔥",instructions:["看準左右兩端飛來的火球跳躍。","對向火球相遇會抵消，後段更快且有大火球。","最後存活者勝。"],controller:{"type":"joystick","actionButton":"跳躍"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
