import { duelLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"椰林木桶逃生","木桶慣性閃避｜靠近椰樹重踏")}
 private trees: THREE.Material[][]=[]
 private updateTrees(now:number) {
   this.tops.forEach((top,i)=>{
     const t=this.logic.trees[i]
     top.rotation.z=Math.max(0,t.ready-now)*Math.sin(now*20)*.11
     // 鏡頭由正 Z 俯看，樹冠投影在樹後，樹腳仍是可操作的目標。
     const obscures=this.logic.ids.some(id=>{
       const p=this.logic.players[id], dz=t.z-p.z
       return dz>=-.6 && dz<=5.2 && Math.abs(p.x-t.x)<2
     })
     for(const material of this.trees[i]){
       if(material.transparent===obscures)continue
       material.transparent=obscures
       material.depthWrite=!obscures
       material.opacity=obscures?.22:1
       material.needsUpdate=true
     }
   })
 }
 private barrel=new THREE.Group();private fruit:THREE.Mesh[]=[];private shadows:THREE.Mesh[]=[];private tops:THREE.Group[]=[]
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.warningMs ?? 700) / 1000);this.arena(14,14,0xe7c98e);for(const t of this.logic.trees){const trunk=cylinder(this.field,.2,2.9,0xa6764b,t.x,1.45,t.z);trunk.rotation.z=.07;const top=new THREE.Group();top.position.set(t.x,2.85,t.z);this.field.add(top);for(let i=0;i<6;i++){const a=i*Math.PI/3;const leaf=ball(top,.6,0x4c9d66,Math.cos(a)*.62,.18,Math.sin(a)*.62);leaf.scale.set(1.65,.18,.6);leaf.rotation.y=-a;ball(top,.18,0x90623d,Math.cos(a)*.3,-.17,Math.sin(a)*.3)}this.tops.push(top)
   const materials:THREE.Material[]=[]
   for(const m of [trunk,...top.children]){
     if(m instanceof THREE.Mesh)materials.push(m.material)
   }
   this.trees.push(materials)
 }for(let i=0;i<18;i++){this.fruit.push(ball(this.field,.24,0x97704a));const m=mesh(this.field,new THREE.TorusGeometry(.63,.035,6,32),mat(0xf5ce59));m.rotation.x=Math.PI/2;this.shadows.push(m)}
 this.characters(.74);this.chars.get(this.logic.solo)!.root.add(this.barrel);this.barrel.position.y=.29;cylinder(this.barrel,.58,.78,0xb68450);for(const y of [-.26,.26])cylinder(this.barrel,.61,.09,0x617487,0,y,0);for(let i=0;i<10;i++){const a=i*Math.PI/5;box(this.barrel,.05,.77,.05,0x8d633e,Math.sin(a)*.57,0,Math.cos(a)*.57)}this.camPos.set(0,19,23);this.camLook.set(0,.7,0)}
 protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,.05,p.z,now);if(id!==this.logic.solo&&now<this.logic.stunned[id])this.chars.get(id)!.setAnimation('hit')}const p=this.logic.players[this.logic.solo];this.barrel.rotation.z+=p.vx*.045;this.barrel.rotation.x+=p.vz*.045;this.updateTrees(now);this.fruit.forEach((m,i)=>{const q=this.logic.drops[i],s=this.shadows[i];if(this.started&&m.visible&&!q)this.particles.spawnDust(m.position.x,.1,m.position.z,6);m.visible=s.visible=!!q;if(q){const f=this.logic.fallProgress(q,now);m.position.set(q.x,2.85-f*f*2.6,q.z);s.position.set(q.x,.055,q.z);s.scale.setScalar(.8+f*.3)}});this.snapshot(now,{solo:this.logic.solo,trees:this.logic.trees,drops:this.logic.drops,stunned:this.logic.stunned})}
 protected status(id:string){return id===this.logic.solo?'木桶｜留意黃色落點':this.now<this.logic.stunned[id]?'暈眩中':'靠近椰樹按重踏'}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'黃色圓圈預告落果｜木桶撐到時間結束',27)}
 protected details() { return duelLabels(this.logic, '木桶手', '攻方') }
 protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"208-coconut-barrel",thumbnail:"🥥",instructions: ({ warningMs }) => ["木桶手移動有慣性，留意樹下黃色落果預警。","跑到椰樹旁重踏，"+(warningMs ? `果實在 ${warningMs/1000} 秒後落下` : "果實會落下")+"。附近隊友會暈眩。","一次落果命中木桶即攻方勝，30秒內未中則木桶手勝。"],controller:{"type":"joystick","actionButton":"重踏"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
