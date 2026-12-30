import { raceLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder} from '@/sdk/expansion-round'
import {gripPins} from '@/animations/holds'
import {Logic} from './logic'
const S=.68
class Game extends ExpansionRound{
 private logic!:Logic;private ropes=new Map<string,THREE.Group[]>()
 constructor(ctx:GameContext){super(ctx,'叢林藤蔓飛躍','藤蔓往前擺時｜放手跳下一條')}
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.recoveryMs ?? 800) / 1000);for(const {p,group} of this.stationGrid(5,9.6)){box(group,4.6,.2,9.1,0x274b3e,0,-.2,0);box(group,4.5,.2,.62,0xa2bd73,0,.05,3.8);box(group,4.5,.2,.66,0x9ae09f,0,.05,3.8-10*S);const ropes:THREE.Group[]=[];for(let j=0;j<10;j++){const z=3.8-j*S;for(const x of [-2,2])cylinder(group,.12,2.6,0x735237,x,1.3,z);box(group,4.3,.14,.15,0x68533c,0,2.65,z);const g=new THREE.Group();group.add(g);g.position.set(0,2.65,z);cylinder(g,.045,1.8,0x6da967,0,-.9,0);ball(g,.11,0x9fd28f,0,-1.8,0);ropes.push(g)}this.ropes.set(p.id,ropes);const c=this.character(p.id,group,0,.65,3.8);c.root.scale.setScalar(.38)}this.cameraForStations()}
 protected play(i:PlayerInput){if(i.inputType==='press'){if(this.logic.press(i.playerId,this.now))this.ctx.audio.whoosh();else this.ctx.audio.fail();this.prompt(i.playerId,'藤蔓 '+this.logic.players[i.playerId].index+' / 10')}}
 protected simulate(_dt:number,_now:number){}
 protected renderGame(_dt:number,now:number){for(const [id,ropes] of this.ropes){const p=this.logic.players[id],c=this.chars.get(id)!;ropes.forEach((g,j)=>g.rotation.x=this.logic.phase(j,now)*.24);const f=Math.max(0,Math.min(1,(now-p.jumpAt)/.3)),index=p.from+(p.index-p.from)*f;const s=this.logic.phase(p.index,now);c.root.position.set(0,.52+(now<p.stunUntil?-.35*Math.sin((p.stunUntil-now)/this.logic.recoveryMs*Math.PI):Math.sin(f*Math.PI)*.7),3.8-index*S-s*.42);c.setFacing(Math.PI);c.setAnimation(p.finishAt!==null?'victory':now<p.stunUntil?'hit':f<1?'jump':'idle');const rope=ropes[p.index];if(rope&&f>=1&&p.finishAt===null&&now>=p.stunUntil){c.root.position.z+=.1;c.pin(gripPins(c,rope,-1.4,-1.53))}else c.pin(null)}this.engine.canvas.dataset.previewVine=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),now})}
 protected details() {
  return raceLabels(this.logic.players, p => `第 ${p.index}/10 段`)
 }
 protected scores(){return this.logic.scores()}
 protected isOver(){return this.logic.over(this.now)}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'前擺放手｜時機精準可跳兩段')}
}
export default defineGame({gameId:"160-vine-swing",thumbnail:"🌿",instructions:["藤蔓擺到前方時放手跳躍，時機準確可跨過一條。","跳錯會跌落並回到原藤蔓，短暫暈眩。","先抵達第十段獲勝，45秒無人完成平手。"],controller:{"type":"single-button","label":"放手跳躍！"},scoring:{unit:"競速分"},create:ctx=>new Game(ctx)})
