import * as THREE from 'three'
import { defineGame,draw,type GameContext } from '@/sdk'
import { box,cylinder } from '@/sdk/expansion-round'
import { BatchStage } from '@/sdk/batch-176-stage'
import { Logic } from './logic'
const scaleZ = .42
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"滾桶草地競速","向上推搖桿滾動木桶；左右移動避開泥地及草叢")}
 private barrels:THREE.Group[]=[]
 private finishFx=new Set<string>()
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.finishDistance);const g=this.field;
 const finish = this.logic.finishDistance
 const length = finish * scaleZ
 box(g,13,.42,length + .8,0x85bf70,0,-.24,.1 - length / 2)
 for(let b = 0; b * 10 < finish; b++) {
   const meters = Math.min(10, finish - b * 10)
   const ratio = meters / 10
   const z = -(b * 10 + meters / 2) * scaleZ
   box(g,12,.07,4.12*ratio,b%2?0x91c878:0xa4d58a,0,.01,z);for(const x of [-6.2,6.2]){box(g,.24,.55,4.1*ratio,0xe7d9a2,x,.25,z);for(let j=0;j<3;j++)box(g,.3,.8,.3,0x966b42,x,.38,z+(j-1)*1.3*ratio)}if(b%3===1||b%3===2){const x=b%3===1?-3:3;box(g,3.3,.10,4.06*ratio,b%3===1?0x8e6547:0x4e8c42,x,.04,z);for(let j=0;j<8;j++)box(g,.16,.15+(j%3)*.07,.28,0x718f45,x+(j%4-1.5)*.68,.12,z+(j<4?-1.1:1.1)*ratio)}if(b%3===0&&b>0){box(g,2.4,.1,4.08*ratio,0x38bdf8,0,.07,z);for(let i=0;i<3;i++){const a=box(g,1.25,.06,.2,0xfff6c6,0,.15,z+(i-1));a.rotation.y=Math.PI/4}}
 }
 for(let i=0;i<12;i++)box(g,1,.08,.6,i%2?0x172033:0xf8fafc,i-5.5,.1,-length);
 for(const p of this.ctx.players){const b=new THREE.Group();g.add(b);const drum=cylinder(b,.48,1.0,0xb47745);drum.rotation.z=Math.PI/2;for(const x of [-.38,.38]){const ring=cylinder(b,.5,.12,0x475569,x,0,0);ring.rotation.z=Math.PI/2}this.barrels.push(b);this.character(p.id,g).root.scale.setScalar(.64)}this.camPos.set(0,29,24);this.camLook.set(0,0,-12)}
 protected renderGame(_dt:number,now:number){for(const [i,id] of this.logic.ids.entries()){const p=this.logic.players[id],b=this.barrels[i];b.position.set(p.x,.52,-p.z*scaleZ);b.rotation.x=p.z*.9;this.actor(id,p.x,1.02,-p.z*scaleZ,now);if(this.started&&p.finish&&!this.finishFx.has(id)){this.finishFx.add(id);this.particles.spawnConfetti(p.x,2.1,-p.z*scaleZ,24)}}this.snapshot(now)}
 protected details() {
  return Object.fromEntries(Object.entries(this.logic.players).map(([id, p]) => [id, p.finish ? `完成 ${p.finish.toFixed(2)} 秒` : `前進 ${p.z.toFixed(2)} m`]))
 }
 protected status(id:string){const p=this.logic.players[id];return p.finish?'已抵達終點':Math.round(p.z/this.logic.finishDistance*100)+'% ｜向上前進，左右閃避'}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'泥地／草叢減速　　藍色箭頭加速　　黑白格終點',27)}
}
export default defineGame({gameId:"176-barrel-rally",thumbnail:"🛢️",instructions:["向上推搖桿滾動木桶；左右移動避開泥地及草叢","踩過綠藍箭頭加速帶可加速，最先到終點獲勝","保留原版路面減速與加速帶，2～8人共用寬道"],controller:{type:'joystick'},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
