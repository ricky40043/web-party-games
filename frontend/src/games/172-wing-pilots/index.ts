import { redBlueLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,mesh,mat} from '@/sdk/expansion-round'
import {Logic} from './logic'
class Game extends ExpansionRound{
 private logic!:Logic;private rigs=new Map<'red'|'blue',{plane:THREE.Group;left:THREE.Mesh;right:THREE.Mesh;gate:THREE.Group;ring:THREE.Group;obstacle:THREE.Group;clouds:THREE.Mesh[]}>()
 constructor(ctx:GameContext){super(ctx,'雙翼飛行接力賽','駕駛轉向｜揮翼者上下交替｜穿彩圈')}
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.finishDistance);for(const [i,t] of (['red','blue'] as const).entries()){const root=new THREE.Group();this.field.add(root);root.position.x=i===0?-5.7:5.7;const color=i===0?0xf26f83:0x5bacee;box(root,10,.25,13,0x8ddcf4,0,-.6,0);for(let k=-5;k<=5;k++)box(root,.035,.025,13,0xc7edf7,k,-.45,0);const plane=new THREE.Group();root.add(plane);const body=ball(plane,.66,color);body.scale.set(.8,.7,1.5);const left=box(plane,1.45,.13,.8,color,-1,.04,0),right=box(plane,1.45,.13,.8,color,1,.04,0);box(plane,.3,.5,.7,0xfde68a,0,.3,1);for(const [j,id] of this.logic.planes[t].members.entries()){const c=this.character(id,plane,(j%2-.5)*.48,.35,(Math.floor(j/2)-.5)*.7);c.root.scale.setScalar(.43);c.setFacing(Math.PI)}const gate=new THREE.Group();root.add(gate);const ring=new THREE.Group();gate.add(ring);for(let j=0;j<6;j++){const m=mesh(ring,new THREE.TorusGeometry(1.15,.13,6,10,Math.PI/3+.03),mat([0xff6f77,0xffb84c,0xfde047,0x60df92,0x60b3f5,0xc49bfa][j]));m.rotation.z=j*Math.PI/3}const obstacle=new THREE.Group();gate.add(obstacle);ball(obstacle,1,0xe05e5e);for(const x of [-.4,.4])ball(obstacle,.13,0xfff0dd,x,.2,.87);const clouds=Array.from({length:8},(_,j)=>{const c=ball(root,.72,0xffffff,(j%2?1:-1)*4.6,.5,j*1.8-6);c.scale.set(1,.4,1.3);return c});this.rigs.set(t,{plane,left,right,gate,ring,obstacle,clouds})}this.camPos.set(0,16,23);this.camLook.set(0,2,0)}
 protected begin(){for(const id of this.logic.ids)this.reconnect(id)}
 protected reconnect(id:string){const p=this.logic.players[id];this.prompt(id,this.logic.planes[p.team].members.length===1?'單人：搖桿操舵＋揮翼鍵':p.pilot?'駕駛：搖桿控制飛機位置':'揮翼：搖桿上下交替')}
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.axis(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y));if(i.inputType==='press'&&this.logic.press(i.playerId,this.now))this.ctx.audio.whoosh()}
 protected simulate(dt:number,now:number){this.logic.step(dt,now)}
 protected disconnect(id:string){this.logic.axis(id,0,0)}
 protected renderGame(_dt:number,now:number){for(const [t,r] of this.rigs){const p=this.logic.planes[t],g=this.logic.gates[p.gate];r.plane.position.set(p.x,3+p.y,2.5);const flap=Math.sin(now*(5+p.boost*2))*.42;r.left.rotation.z=flap;r.right.rotation.z=-flap;r.gate.visible=!!g&&g.z<=this.logic.finishDistance;if(g){r.gate.position.set(g.x,3+g.y,2.5-Math.min(9,Math.max(0,g.z-p.z)*.9));r.ring.visible=g.ring;r.obstacle.visible=!g.ring}r.clouds.forEach((m,i)=>m.position.z=(i*1.8+p.z*.6)%14-7)}this.engine.canvas.dataset.previewPilots=JSON.stringify({players:this.logic.ids.map(id=>this.logic.players[id]),planes:this.logic.planes,gates:this.logic.gates})}
 protected details() {
  return redBlueLabels(this.logic.teamOf, team => ' ' + (Math.round(this.logic.planes[team].z * 100) / 100).toFixed(2) + ' m')
 }
 protected scores(){return this.logic.scores()}protected teams(){return this.logic.teamOf}protected isOver(){return this.logic.over()||super.isOver()}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'紅 '+this.logic.planes.red.z.toFixed(0)+'m ｜ 藍 '+this.logic.planes.blue.z.toFixed(0)+'m ｜ 終點 '+this.logic.finishDistance+'m')}
}
export default defineGame({gameId:"172-wing-pilots",thumbnail:"✈️",instructions:["每隊前方駕駛操舵，後方隊員上下交替推動搖桿揮翼；單人隊另用揮翼按鍵。","飛入彩色加速圈可增速，紅色障礙會撞退飛行器。","率先抵達終點的隊伍獲勝，60秒未完賽時依進度排名。"],controller:{"type":"joystick","actionButton":"揮翼"},scoring:{unit:"團隊進度"},create:ctx=>new Game(ctx)})
