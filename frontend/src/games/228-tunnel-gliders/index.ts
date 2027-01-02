import { survivalLabel } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"隧道飛翼生存","搖桿控制飛翼上下左右。")}
private rings:THREE.Mesh[]=[];private hazards:THREE.Group[]=[];private wings=new Map<string,THREE.Group>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.startingHealth);for(let i=0;i<13;i++){const m=mesh(this.field,new THREE.TorusGeometry(5.6,.11,6,40),mat(i%2?0xffa63d:0x1f2c4d),0,3.7,-i*2.8);m.scale.y=.75;m.userData.skipDetailedPbr=true;this.rings.push(m)}for(const x of [-5.7,5.7])box(this.field,.18,.18,36,0xacc7dc,x,.3,-16);for(let i=0;i<this.logic.hazards.length;i++){const g=new THREE.Group();this.field.add(g);ball(g,.69,0x62778e);for(let j=0;j<8;j++){const a=j*Math.PI/4;ball(g,.22,0x8d9eb4,Math.cos(a)*.67,Math.sin(a)*.67,0)}ball(g,.11,0xf1c969,-.22,.15,.61);ball(g,.11,0xf1c969,.22,.15,.61);this.hazards.push(g)}for(const id of this.logic.ids){const c=this.character(id);c.root.scale.setScalar(.52);c.setFacing(Math.PI);const g=new THREE.Group();c.root.add(g);box(g,.42,.26,1.5,this.ctx.player(id)?.hex??'#e7d7a8',0,.14,0);box(g,1.7,.1,.55,0xa6c5d8,0,.09,.05);box(g,.08,.48,.3,0x6c839c,0,.28,.65);this.wings.set(id,g)}this.camPos.set(0,8.8,16);this.camLook.set(0,3.5,-7)}
protected renderGame(_dt:number,now:number){this.rings.forEach((m,i)=>m.position.z=-((i*2.8-now*8+3600)%36.4));this.hazards.forEach((g,i)=>{const q=this.logic.hazards[i],z=(now-q.at)*9;g.visible=z>=-34&&z<=1.3;g.position.set(q.x,3.7-q.z,z);g.scale.setScalar(q.r/.69);g.rotation.z=now*.6});for(const id of this.logic.ids){const p=this.logic.players[id],c=this.chars.get(id)!;c.root.visible=!p.out;c.root.position.set(p.x,3.7-p.z,0);c.root.rotation.z=-p.dx*.24;c.setAnimation(now-p.hit<.2?'hit':'idle');this.wings.get(id)!.rotation.x=p.dz*.12}this.snapshot(now,{hazards:this.logic.hazards})}
 protected details() {
  return Object.fromEntries(Object.entries(this.logic.players).map(([id, p]) => [id, survivalLabel(p.out ? Math.max(0, p.hit) : null)]))
 }
protected status(id:string){const p=this.logic.players[id];return p.out?'已淘汰':'剩餘 '+p.hp+' 命｜避開迎面障礙'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'飛越隧道｜生命用完即淘汰｜存活 '+this.logic.ids.filter(id=>!this.logic.players[id].out).length+' 人',27)}

}
export default defineGame({gameId:"228-tunnel-gliders",thumbnail:"✈️",instructions:["搖桿控制飛翼上下左右。","避開飛來的障礙，生命用完即淘汰。","最後存活者勝，時間到存活並列。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
