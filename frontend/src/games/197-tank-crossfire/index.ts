import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"機甲坦克交鋒","移動直射｜停下拋射越障｜兩命")}
 private tanks=new Map<string,THREE.Group>();private bullets:THREE.Mesh[]=[]
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.startingHealth);this.arena(14,14,0x8e9d8c);for(let i=0;i<7;i++){box(this.field,13,.025,.035,0xaec1ac,0,.005,i*2-6);box(this.field,.035,.025,13,0xaec1ac,i*2-6,.005,0)}for(const p of this.logic.pillars){cylinder(this.field,.59,1.85,0x596a79,p.x,.92,p.z);cylinder(this.field,.68,.18,0xc1d0d4,p.x,1.86,p.z)}for(const id of this.logic.ids){const t=new THREE.Group();this.field.add(t);const color=this.ctx.player(id)?.hex??'#c1ddcf';box(t,1.02,.4,1.19,color,0,.35,0);for(const x of [-.53,.53]){box(t,.29,.32,1.32,0x2b3742,x,.23,0);for(let i=0;i<5;i++){const w=cylinder(t,.15,.29,0x788b90,x,.24,i*.24-.48);w.rotation.z=Math.PI/2}}cylinder(t,.4,.31,color,0,.7,0);const gun=cylinder(t,.115,.94,0x48566c,0,.76,.63);gun.rotation.x=Math.PI/2;const c=this.character(id,t,0,.55,0);c.root.scale.setScalar(.38);c.setFacing(0);this.tanks.set(id,t)}for(let i=0;i<72;i++)this.bullets.push(ball(this.field,.15,0xffce60));this.camPos.set(0,22,22);this.camLook.set(0,.2,0)}
 protected renderGame(_dt:number,now:number){this.chars.forEach(c=>c.stepUp(0.48,0.55));for(const id of this.logic.ids){const p=this.logic.players[id],t=this.tanks.get(id)!;t.position.set(p.x,0,p.z);t.rotation.y=Math.atan2(p.fx,p.fz);t.visible=!p.out||now-p.hit<.5;t.scale.setScalar(p.out?Math.max(.05,1-(now-p.hit)*2):1);if(now-p.hit<.12)this.spark(id,p.x,.8,p.z,0xff8255,6);this.chars.get(id)!.setAnimation(p.out?'fall':now-p.last<.2?'attack':'idle')}this.bullets.forEach((m,i)=>{const q=this.logic.shots[i];m.visible=!!q;if(q)m.position.set(q.x,q.lob?.4+Math.sin(Math.min(1,q.age/.8)*Math.PI)*2.8:.63,q.z)});this.snapshot(now,{shots:this.logic.shots,pillars:this.logic.pillars})}
 protected status(id:string){const p=this.logic.players[id];return p.out?'已淘汰':p.hp+' 命｜'+(Math.hypot(p.dx,p.dz)<.12?'拋射':'直射')}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'移動直射｜停下拋射｜兩次受擊淘汰',27)}
 protected details() {
  return Object.fromEntries(this.logic.ids.map(id => {
   const p = this.logic.players[id]
   return [id, p.out ? '存活 ' + p.hit.toFixed(3) + ' 秒' : '剩 ' + p.hp + ' 命']
  }))
 }
}
export default defineGame({gameId:"197-tank-crossfire",thumbnail:"🚜",instructions: ({ startingHealth }) => ["移動並面向對手時按射擊，炮彈直線前進。","放開搖桿後按射擊，沿最後面向拋射越過柱形掩體。",(startingHealth ? `中彈 ${startingHealth} 次` : "生命用完")+"就淘汰，最後存活者贏。直射彈能互相抵消。"],controller:{"type":"joystick","actionButton":"射擊"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
