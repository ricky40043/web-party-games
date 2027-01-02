import { raceLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,mesh,mat} from '@/sdk/expansion-round'
import {Logic} from './logic'
const S=.41
class Game extends ExpansionRound{
 private logic!:Logic;private rigs=new Map<string,{rocks:THREE.Mesh[];goal:THREE.Mesh}>()
 constructor(ctx:GameContext){super(ctx,'太空隕石漂流','慣性漂浮｜撞到隕石會暈眩')}
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.recoveryMs ?? 750) / 1000);for(const {p,group} of this.stationGrid(5.5,9.3)){box(group,5.0,.2,8.8,0x151e38,0,-.16,0);for(let j=0;j<18;j++)ball(group,.035,0xdce6ff,Math.sin(j*9.13)*2.3,.03,Math.cos(j*6.9)*4);const rocks=this.logic.players[p.id].rocks.map((o,i)=>{const m=mesh(group,new THREE.DodecahedronGeometry(o.r*S,0),mat(i%2?0x778195:0x9aa0ac));for(let j=0;j<3;j++)ball(m,o.r*S*.14,0x545c72,Math.cos(j*2.1)*o.r*S*.65,.12,Math.sin(j*2.1)*o.r*S*.65);return m});const goal=mesh(group,new THREE.TorusGeometry(1.82,.08,8,28),mat(0x9de8bf),0,.15,0);goal.rotation.x=Math.PI/2;this.rigs.set(p.id,{rocks,goal});const c=this.character(p.id,group,0,.32,2.9);c.root.scale.setScalar(.55)}this.cameraForStations()}
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.axis(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y))}
 protected simulate(dt:number,now:number){this.logic.step(dt,now)}
 protected disconnect(id:string){this.logic.axis(id,0,0)}
 protected renderGame(_dt:number,now:number){for(const [id,r] of this.rigs){const p=this.logic.players[id],c=this.chars.get(id)!;r.rocks.forEach((m,i)=>{const o=p.rocks[i],z=2.9-(o.y-p.y)*S;m.position.set(o.x*S,.26,z);m.rotation.set(now*.4+i*.7,now*.6,i);m.visible=z>-4.2&&z<4.3&&Math.abs(o.x)<6&&(!o.hit||now-o.hitAt<.7)});r.goal.position.z=2.9-(45-p.y)*S;r.goal.visible=r.goal.position.z>=-4.1;c.root.position.set(p.x*S,.25+Math.sin(now*4)*.045,2.9);c.setFacing(Math.atan2(p.vx,-p.vy));c.setAnimation(p.finishAt!==null?'victory':now<p.stunUntil?'hit':'jump')}this.engine.canvas.dataset.previewAsteroid=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),now})}
 protected details() {
  return raceLabels(this.logic.players, p => `前進 ${(Math.round(p.y * 10) / 10).toFixed(1)} m`)
 }
 protected scores(){return this.logic.scores()}
 protected isOver(){return this.logic.over(this.now)}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'太空慣性｜撞到的石頭會飛離路徑')}
}
export default defineGame({gameId:"163-asteroid-float",thumbnail:"☄️",instructions:["推搖桿在太空中加速移動，放開後會繼續漂浮。","撞到隕石會短暫暈眩，被撞的隕石會飛離路徑。","先漂浮通過終點環獲勝，45秒截止。"],controller:{"type":"joystick"},scoring:{unit:"競速分"},create:ctx=>new Game(ctx)})
