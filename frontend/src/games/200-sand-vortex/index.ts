import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"流沙漩渦淘金","單人旋轉流沙｜多人搶金避開中心")}
 private sand=new THREE.Group();private coins:THREE.Group[]=[]
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.coinStart);this.field.add(this.sand);for(let i=0;i<13;i++){const r=.65+i*.43;cylinder(this.sand,r,.09, i%2?0xd9ab64:0xe5c184,0,-.65+i*.055,0)}cylinder(this.field,.66,.05,0x352b34,0,-.7,0);for(let i=0;i<20;i++){const a=i*2*Math.PI/20;const m=box(this.sand,.12,.025,2.6,0xc18e53,Math.sin(a)*3.2,.13,Math.cos(a)*3.2);m.rotation.y=a+.48}for(const q of this.logic.coins){const g=new THREE.Group();this.field.add(g);if(q.value===3){const m=ball(g,.26,0xc28648);m.scale.set(1,1.3,.85);cylinder(g,.115,.09,0xf2ca66,0,.32,0)}else{const m=cylinder(g,.17,.09,0xffce48);m.rotation.x=Math.PI/2}this.coins.push(g)}box(this.field,3,.55,2,0x626775,0,.15,-7);this.characters(.78);this.camPos.set(0,21,23);this.camLook.set(0,0,0)}
 protected renderGame(_dt:number,now:number){this.sand.rotation.y=-this.logic.angle;this.logic.coins.forEach((q,i)=>{const m=this.coins[i];if(this.started&&m.visible&&q.gone)this.particles.spawnSparks(m.position.x,m.position.y+.25,m.position.z,0xffdc80,6);m.visible=!q.gone;m.position.set(q.x,Math.hypot(q.x,q.z)*.12-.57,q.z);m.rotation.y=now*3+i});for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,id===this.logic.solo?.44:p.out?-.5-(now-p.hit)*1.6:Math.hypot(p.x,p.z)*.12-.57,p.z,now)}this.snapshot(now,{solo:this.logic.solo,coins:this.logic.coins,spin:this.logic.spin})}
 protected status(id:string){const p=this.logic.players[id];return id===this.logic.solo?'旋轉流沙｜'+p.score+' 幣':p.out?'已落入流沙｜保留 '+p.score+' 幣':'搶幣｜遠離中心｜'+p.score+' 幣'}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'漩渦 '+this.logic.players[this.logic.solo].score+' 幣　｜　淘金隊平均 '+(this.logic.total(1)/this.logic.crew.length).toFixed(1)+' 幣',26)}
 protected details() {
  const average = this.logic.total(1) / Math.max(1, this.logic.crew.length)
  return Object.fromEntries(this.logic.ids.map(id => [id, id === this.logic.solo
   ? '漩渦 ' + this.logic.total(0) + ' 幣'
   : '淘金隊平均 ' + average.toFixed(2) + ' 幣']))
 }
 protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"200-sand-vortex",thumbnail:"🏜️",instructions:["單人左右推搖桿，改變流沙旋轉方向與吸力。","其他人移動搶取金幣或錢袋；靠近中心會被吸下，已取得的金幣保留。","金幣1分、錢袋3分；多人隊以平均幣量和單人比較。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
