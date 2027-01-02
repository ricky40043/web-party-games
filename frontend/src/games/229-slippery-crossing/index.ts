import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"果皮岔路競走","向中央拱門移動。")}
private peels=new Map<string,THREE.Group[]>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.stunMs ?? 1000) / 1000);for(const {p,group} of this.stationGrid(5,5.7)){const park=new THREE.Group();group.add(park);park.scale.setScalar(.48);box(park,10,.18,10,0x82b38b,0,.04,0);for(let j=0;j<10;j++)box(park,9.8,.04,.06,0x9dc79e,0,.15,j-4.5);for(const x of [-.65,.65])box(park,.17,1.2,.2,0xe7d7a9,x,.68,0);box(park,1.45,.2,.27,0xe7d7a9,0,1.32,0);cylinder(park,.5,.06,0xf1d16d,0,.18,0);const items:THREE.Group[]=[];for(const q of this.logic.peels[p.id]){const g=new THREE.Group();park.add(g);g.position.set(q.x,.17,q.z);for(let j=0;j<3;j++){const m=box(g,.12,.09,.43,0xf4ce61,Math.sin(j*2.094)*.16,.05,Math.cos(j*2.094)*.16);m.rotation.y=j*2.094}ball(g,.08,0x947347,0,.1,0);items.push(g)}this.peels.set(p.id,items);this.character(p.id,park,0,.15,4.5).root.scale.setScalar(.85)}this.cameraForStations()}
protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,.16,p.z,now);if(now<this.logic.stun[id])this.chars.get(id)!.setAnimation('hit');this.peels.get(id)!.forEach((g,i)=>g.visible=!this.logic.peels[id][i].used)}this.snapshot(now,{peels:this.logic.peels,stun:this.logic.stun})}
 protected details() {
  return Object.fromEntries(Object.entries(this.logic.players).map(([id, p]) => [id, p.finish ? `完成 ${p.finish.toFixed(2)} 秒` : `離終點 ${(10 - p.score).toFixed(2)} m`]))
 }
protected status(id:string){return this.now<this.logic.stun[id]?'滑倒！': '走向中央拱門'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'避開果皮｜走到中央拱門')}

}
export default defineGame({gameId:"229-slippery-crossing",thumbnail:"🍌",instructions: ({ stunMs }) => ["向中央拱門移動。",stunMs ? `踩到果皮會暈眩 ${stunMs/1000} 秒。` : "踩到果皮會暈眩。","先到中央勝。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
