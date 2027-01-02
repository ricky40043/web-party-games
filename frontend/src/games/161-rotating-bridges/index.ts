import { raceLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,cylinder} from '@/sdk/expansion-round'
import {Logic} from './logic'
const Z=(row:number)=>3.65-row*.91
class Game extends ExpansionRound{
 private logic!:Logic;private gates=new Map<string,THREE.Group[][]>()
 constructor(ctx:GameContext){super(ctx,'旋轉橋迷陣','等出口對齊｜選列找路')}
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration, this.ctx.options?.speedPercent);for(const {p,group} of this.stationGrid(5.2,9.6)){box(group,4.8,.22,9.2,0x2d4f71,0,-.24,0);const gates:THREE.Group[][]=[];for(let j=0;j<8;j++){const row:THREE.Group[]=[];for(let lane=0;lane<2;lane++){const x=(lane-.5)*1.55,z=Z(j);cylinder(group,.36,.14,0x98a4ac,x,.1,z);box(group,.17,.08,.55,0xb9c6cf,x,.15,z-.46);if(lane===0)box(group,.83,.08,.17,0xb9c6cf,0,.15,z);const g=new THREE.Group();group.add(g);g.position.set(x,.24,z);cylinder(g,.33,.12,(j+lane)%2===0?0x4289e0:0xec6060);box(g,.90,.10,.18,(j+lane)%2===0?0x76b3fa:0xf89797);row.push(g)}gates.push(row)}box(group,3.0,.15,.62,0x87d7a1,0,.15,Z(8));this.gates.set(p.id,gates);const c=this.character(p.id,group,-.775,.31,Z(0));c.root.scale.setScalar(.35)}this.cameraForStations()}
 protected play(i:PlayerInput){if(i.inputType==='axis'&&this.logic.move(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y),this.now)){this.ctx.audio.tick();this.prompt(i.playerId,'第 '+this.logic.players[i.playerId].row+' / 8 關')}}
 protected simulate(_dt:number,_now:number){}
 protected renderGame(dt:number,now:number){for(const [id,gates] of this.gates){const p=this.logic.players[id];gates.forEach((row,j)=>row.forEach((g,l)=>g.rotation.y=this.logic.angle(j,l,now)));const c=this.chars.get(id)!;c.root.position.lerp(new THREE.Vector3((p.lane-.5)*1.55,.33,Z(p.row)),Math.min(1,dt*16));c.setFacing(Math.PI);c.setAnimation(p.finishAt!==null?'victory':now-p.last<.18?'run':'idle')}this.engine.canvas.dataset.previewBridges=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),now})}
 protected details() {
  return raceLabels(this.logic.players, p => `通過 ${p.row}/8 關`)
 }
 protected scores(){return this.logic.scores()}
 protected isOver(){return this.logic.over(this.now)}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'藍色全轉｜紅色往返｜出口對齊才能走')}
}
export default defineGame({gameId:"161-rotating-bridges",thumbnail:"🔄",instructions:["推搖桿選擇左右列或向前。","藍色旋轉台全轉，紅色台只來回轉；橋的方向對齊才可通過。","完成八關先到終點者勝，45秒截止。"],controller:{"type":"joystick"},scoring:{unit:"競速分"},create:ctx=>new Game(ctx)})
