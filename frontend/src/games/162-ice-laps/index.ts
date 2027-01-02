import { raceLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,mesh,mat,cylinder} from '@/sdk/expansion-round'
import {Logic} from './logic'
const S=.34
class Game extends ExpansionRound{
 private logic!:Logic
 constructor(ctx:GameContext){super(ctx,'冰上競速','向上加速｜左右轉向｜別撞壁')}
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.laps);for(const {p,group} of this.stationGrid(5.4,6.9)){cylinder(group,6.45*S,.18,0x98ddf0,0,.05,0);cylinder(group,3.0*S,.26,0x344a69,0,.12,0);for(const r of [3.0,6.4]){const m=mesh(group,new THREE.TorusGeometry(r*S,.06,8,48),mat(r===3?0xe0eff9:0xc7edff),0,.18,0);m.rotation.x=Math.PI/2}for(let i=0;i<5;i++)box(group,.19,.035,.22,i%2===0?0xffffff:0x334155,(3.5+i*.55)*S,.16,0);const c=this.character(p.id,group,4.8*S,.18,0);c.root.scale.setScalar(.55);const blade=box(c.gear,.5,.05,.13,0x9cc7e4,0,.03,0);blade.rotation.y=Math.PI/2}this.cameraForStations()}
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.axis(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y))}
 protected simulate(dt:number,now:number){this.logic.step(dt,now)}
 protected disconnect(id:string){this.logic.axis(id,0,0)}
 protected renderGame(_dt:number,now:number){for(const [id,c] of this.chars){const p=this.logic.players[id],a=p.angle;c.root.position.set(Math.cos(a)*p.radius*S,.17,-Math.sin(a)*p.radius*S);c.setFacing(Math.atan2(-Math.sin(a),-Math.cos(a)));c.root.rotation.z=p.radial*.12;c.setAnimation(p.finishAt!==null?'victory':now-p.hitAt<.25?'hit':p.speed>.3?'run':'idle')}this.engine.canvas.dataset.previewIceLaps=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),now})}
 protected details() {
  return raceLabels(this.logic.players, p => `${(Math.round(p.angle * 10) / 10 / (Math.PI * 2)).toFixed(2)}/${this.logic.laps} 圈`)
 }
 protected scores(){return this.logic.scores()}
 protected isOver(){return this.logic.over(this.now)}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,this.logic.laps+' 圈｜內側較短，但撞壁會減速')}
}
export default defineGame({gameId:"162-ice-laps",thumbnail:"⛸️",instructions:["搖桿向上加速，左右調整滑行半徑；放開後仍有冰面慣性。","靠內側路線較短，但別撞上內外圍障礙，撞壁會減速。","逆時針滑滿指定圈數先到終點勝，60秒無人完賽平手。"],controller:{"type":"joystick"},scoring:{unit:"競速分"},create:ctx=>new Game(ctx)})
