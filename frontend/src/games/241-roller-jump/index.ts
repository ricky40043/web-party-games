import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"雙向滾輪跳躍","看準左右兩端滾來的齒輪。")}
private wheels:THREE.Group[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.rollerCount);box(this.field,18,.18,9,0x69abc7,0,-1.2,0);for(let j=0;j<14;j++)box(this.field,.95,.5,2.15,0x8b9ca8,j-6.5,-.25,0);for(const x of [-7,7]){box(this.field,1.2,3,3,0x6c8094,x,1.25,0);box(this.field,1.35,.2,3.2,0xc3ccd2,x,2.85,0)}for(let i=0;i<this.logic.rollers.length;i++){const g=new THREE.Group();this.field.add(g);cylinder(g,.48,1.75,0x64788d,0,.5,0).rotation.x=Math.PI/2;for(let j=0;j<10;j++){const a=j*Math.PI/5;box(g,.15,.18,1.8,0xe3b875,Math.sin(a)*.48,.5+Math.cos(a)*.48,0).rotation.z=-a}this.wheels.push(g)}this.characters(.72);this.camPos.set(0,13,22);this.camLook.set(0,.4,0)}
protected renderGame(_dt:number,now:number){this.wheels.forEach((m,i)=>{const q=this.logic.rollers[i],x=this.logic.pos(q,now);m.visible=now>=q.at&&Math.abs(x)<8;m.position.x=x;m.rotation.z=now*q.speed*Math.sign(q.from)});for(const id of this.logic.ids){const p=this.logic.players[id],h=this.logic.height(id,now);this.actor(id,p.x,p.out?-Math.min(2,(now-p.hit)*3):h+.04,0,now);if(h>.1&&!p.out)this.chars.get(id)!.setAnimation('jump')}this.snapshot(now,{rollers:this.logic.rollers,jump:this.logic.jump,teamOf:this.logic.teamOf})}
protected status(id:string){return this.logic.players[id].out?'已淘汰':'看準左右來輪｜按跳躍'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'雙向滾輪｜剩餘 '+this.logic.ids.filter(id=>!this.logic.players[id].out).length+' 人')}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"241-roller-jump",thumbnail:"🛞",instructions:["看準左右兩端滾來的齒輪。","按跳躍避開，碰撞即淘汰。","最後存活隊伍勝。"],controller:{"type":"joystick","actionButton":"跳躍"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
