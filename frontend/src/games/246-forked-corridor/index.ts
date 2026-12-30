import { survivalLabel } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"暗道岔路追逃","左右選擇岔路；障礙位置事先未知。")}
private tracks=new Map<string,{walls:THREE.Mesh[];blocks:THREE.Mesh[];chaser:THREE.Group;marks:THREE.Mesh[]}>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.forks);for(const {p,group} of this.stationGrid(5.7,7.4)){const lane=new THREE.Group();group.add(lane);lane.scale.setScalar(.72);box(lane,8,.25,13,0x536478,0,-.14,-1);const walls:THREE.Mesh[]=[],marks:THREE.Mesh[]=[],blocks:THREE.Mesh[]=[];for(let j=0;j<9;j++){for(const x of [-3.85,3.85]){walls.push(box(lane,.25,1.25,1.3,0x405065,x,.6,-6+j*1.45));ball(lane,.075,0xf0bc75,x,.9,-6+j*1.45)}marks.push(box(lane,.08,.025,.65,0x91a3b3,0,.02,-6+j*1.45))}for(let j=0;j<3;j++)blocks.push(box(lane,2.9,.75,.75,0x91755e,0,.37,-2-j*.9));const chaser=new THREE.Group();lane.add(chaser);box(chaser,1.2,.9,1.1,0x8998a9,0,.8,0);for(const x of [-.75,.75])ball(chaser,.35,0xd6a46d,x,.75,-.15);for(const x of [-.25,.25])ball(chaser,.12,0xf7bd69,x,1.0,-.57);this.character(p.id,lane,0,.1,1.2).root.scale.setScalar(.84);this.tracks.set(p.id,{walls,blocks,chaser,marks})}this.cameraForStations()}
protected renderGame(_dt:number,now:number){const r=Math.min(this.logic.forks-1,Math.floor(now/4)),t=now-r*4;for(const id of this.logic.ids){const p=this.logic.players[id],a=this.tracks.get(id)!;this.actor(id,p.x,.05,1.2,now);if(!p.out)this.chars.get(id)!.setAnimation(now-p.hit<.3?'hit':'run');a.chaser.position.set(p.x*.5,0,1.2+this.logic.gap[id]*.42);a.blocks.forEach((m,j)=>{m.visible=t>=2.4;m.position.set(this.logic.bad[r]===0?-1.9:1.9,.38,1.2+(t-2.4)*5-j*.8)});a.marks.forEach((m,j)=>m.position.z=((j*1.45+now*5)%13)-7)}this.snapshot(now,{round:r,phase:t,gap:this.logic.gap,bad:t>=2.4?this.logic.bad[r]:-1})}
 protected details() {
  return Object.fromEntries(Object.entries(this.logic.players).map(([id, p]) => [id, survivalLabel(p.out ? p.score : null)]))
 }
protected status(id:string){return this.logic.players[id].out?'已淘汰':'追兵距離 '+this.logic.gap[id].toFixed(1)+'｜盲選左右岔路'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'暗道岔路｜障礙線在通過後揭曉')}

}
export default defineGame({gameId:"246-forked-corridor",thumbnail:"🏃",instructions:["左右選擇岔路；障礙位置事先未知。","走錯會被追兵拉近，走對可拉開距離。","被追上淘汰，最後生存者勝。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
