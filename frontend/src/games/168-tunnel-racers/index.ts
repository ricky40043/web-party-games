import { raceLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,mesh,mat} from '@/sdk/expansion-round'
import {Logic} from './logic'
class Game extends ExpansionRound{
 private logic!:Logic;private rigs=new Map<string,{runner:THREE.Group;gate:THREE.Group;sectors:THREE.Mesh[];rails:THREE.Mesh[]}>()
 constructor(ctx:GameContext){super(ctx,'電光管道競速','左右轉向｜綠色加速｜閃電安全缺口')}
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.gateCount);for(const {p,group} of this.stationGrid(5.6,6.7)){for(let j=0;j<8;j++){const a=j*Math.PI/4;box(group,.12,.12,6.2,0x6890ab,Math.sin(a)*1.72,2.1-Math.cos(a)*1.72,0)}const gate=new THREE.Group();group.add(gate);const sectors=Array.from({length:8},(_,j)=>{const a=j*Math.PI/4;const m=mesh(gate,new THREE.TorusGeometry(1.72,.18,6,8,Math.PI/4-.05),mat(0x5ce68a),0,2.1,0);m.rotation.z=a-Math.PI/2-Math.PI/8;return m});const rails=Array.from({length:5},(_,j)=>mesh(group,new THREE.TorusGeometry(1.78,.055,5,32),mat(0x98b6d1),0,2.1,j*1.3-2.6));const runner=new THREE.Group();group.add(runner);box(runner,.6,.23,.85,p.hex);ball(runner,.28,0xdbeafe,0,.14,0);const c=this.character(p.id,runner,0,.12,0);c.root.scale.setScalar(.47);c.setFacing(Math.PI);this.rigs.set(p.id,{runner,gate,sectors,rails})}this.cameraForStations();this.camPos.y+=3}
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.axis(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y))}
 protected simulate(dt:number,now:number){this.logic.step(dt,now)}
 protected disconnect(id:string){this.logic.axis(id,0,0)}
 protected renderGame(_dt:number,now:number){for(const [id,r] of this.rigs){const p=this.logic.players[id],g=this.logic.gates[p.gate];r.runner.position.set(Math.sin(p.angle)*1.52,2.1-Math.cos(p.angle)*1.52,.9);r.runner.rotation.z=p.angle;r.gate.visible=!!g;if(g){r.gate.position.z=.9-Math.max(0,g.z-p.z)*.46;r.sectors.forEach((m,j)=>{const ok=j===g.safe||j===(g.safe+1)%8;(m.material as THREE.MeshStandardMaterial).color.setHex(g.boost?(ok?0x4ade80:0x496378):(ok?0x4ade80:0xf97316))})}r.rails.forEach((m,j)=>m.position.z=((j*1.3+p.z*.32)%6.5)-3.25);this.chars.get(id)!.setAnimation(now<p.stun?'hit':'idle')}this.engine.canvas.dataset.previewTunnel=JSON.stringify({players:this.logic.ids.map(id=>this.logic.players[id]),gates:this.logic.gates})}
 /** 規則：沒完賽的人並列，所以不列出各自距離 */
 protected details(){return raceLabels(this.logic.players,()=>'未完賽')}
 protected scores(){return this.logic.scores()}protected isOver(){return this.logic.over()||super.isOver()}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'前進 '+Math.max(...Object.values(this.logic.players).map(p=>p.z)).toFixed(0)+' / '+this.logic.finishDistance+' m')}
}
export default defineGame({gameId:"168-tunnel-racers",thumbnail:"⚡",instructions:["左右搖桿沿管壁轉向，載具自動前進。","綠色加速板提升速度；電擊門只有兩個相鄰區段安全，其餘會暈眩減速。","先到終點勝，60秒未完賽者並列。"],controller:{"type":"joystick"},scoring:{unit:"完賽"},create:ctx=>new Game(ctx)})
