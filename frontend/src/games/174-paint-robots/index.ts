import { redBlueLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder} from '@/sdk/expansion-round'
import {Logic} from './logic'
class Game extends ExpansionRound{
 private logic!:Logic;private targets:{g:THREE.Group;body:THREE.Mesh}[]=[];private shots:THREE.Mesh[]=[];private guns=new Map<string,THREE.Group>()
 constructor(ctx:GameContext){super(ctx,'彩彈機器人爭奪戰','上下移動｜染色機器人｜最後顏色算分')}
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.targetsCount);box(this.field,14.8,.35,9.7,0xe5d2b9,0,-.18,0);for(let i=-6;i<=6;i++)for(let j=-4;j<=4;j++)box(this.field,.93,.025,.93,(i+j)%2===0?0xeedfc8:0xe5ceb2,i,.012,j);for(const x of [-6.4,6.4])box(this.field,.12,.06,9.2,x<0?0xf16f85:0x62b4fa,x,.05,0);for(const p of this.ctx.players){const q=this.logic.players[p.id],g=new THREE.Group(),color=q.team==='red'?0xf16f85:0x62b4fa;this.field.add(g);box(g,.85,.4,1.0,color,0,.25,0);const barrel=cylinder(g,.16,.85,0x4b5563,q.team==='red'?.5:-.5,.57,0);barrel.rotation.z=Math.PI/2;const c=this.character(p.id,g,0,.35,0);c.root.scale.setScalar(.55);c.setFacing(q.team==='red'?Math.PI/2:-Math.PI/2);this.guns.set(p.id,g)}for(let i=0;i<this.logic.targetsCount;i++){const g=new THREE.Group();this.field.add(g);const body=box(g,.62,.65,.62,0xe0dacb,0,.55,0);box(g,.5,.28,.48,0x334155,0,1.01,0);for(const x of [-.15,.15])ball(g,.065,0x9de6ef,x,1.02,.25);for(const x of [-.19,.19])box(g,.19,.16,.34,0x73808a,x,.12,0);this.targets.push({g,body})}for(let i=0;i<64;i++)this.shots.push(ball(this.field,.13,0xffd23f));this.camPos.set(0,19,21);this.camLook.set(0,.2,0)}
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.axis(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y));if(i.inputType==='press'&&this.logic.press(i.playerId,this.now))this.ctx.audio.tick()}
 protected simulate(dt:number,now:number){const before=this.logic.targets.map(t=>t.team);this.logic.step(dt,now);this.logic.targets.forEach((t,i)=>{if(t.team!==before[i]&&t.team){const color=t.team==='red'?0xf16f85:0x62b4fa;this.particles.spawnSparks(t.x,.6,-t.y,color,9)}})}
 protected disconnect(id:string){this.logic.axis(id,0,0)}
 protected renderGame(_dt:number,now:number){this.targets.forEach((m,i)=>{const q=this.logic.targets[i];m.g.position.set(q.x,Math.sin(now*8+i)*.045,-q.y);m.g.rotation.y=Math.atan2(q.vx,-q.vy);(m.body.material as THREE.MeshStandardMaterial).color.setHex(q.team==='red'?0xf16f85:q.team==='blue'?0x62b4fa:0xe0dacb)});this.shots.forEach((m,i)=>{const s=this.logic.shots[i];m.visible=!!s;if(s){m.position.set(s.x,.58,-s.y);(m.material as THREE.MeshStandardMaterial).color.setHex(s.team==='red'?0xf16f85:0x62b4fa)}});for(const [id,g] of this.guns){const p=this.logic.players[id];g.position.set(p.x,0,-p.y);this.chars.get(id)!.setAnimation(now<p.stun?'hit':now-p.last<.16?'attack':'idle')}this.engine.canvas.dataset.previewPaint=JSON.stringify({players:this.logic.ids.map(id=>this.logic.players[id]),targets:this.logic.targets})}
 protected details() {
  return redBlueLabels(this.logic.teamOf, team => ' ' + this.logic.count(team) + ' 個')
 }
 protected scores(){return this.logic.scores()}protected teams(){return this.logic.teamOf}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'紅色 '+this.logic.count('red')+' ｜ 藍色 '+this.logic.count('blue')+' ｜ 未染 '+(this.logic.targetsCount-this.logic.count('red')-this.logic.count('blue')))}
}
export default defineGame({gameId:"174-paint-robots",thumbnail:"🎨",instructions:({targetsCount})=>["上下搖桿在自己區域移動，按鍵發射彩彈。",(targetsCount?targetsCount+" 個機器人來回移動，":"機器人來回移動，")+"可被反覆染成隊伍顏色；射到對方玩家會讓對方暈眩。","30秒結束時染成自己隊色的機器人較多者勝，不累計歷史命中。"],controller:{"type":"joystick","actionButton":"發射彩彈"},scoring:{unit:"占領數"},create:ctx=>new Game(ctx)})
