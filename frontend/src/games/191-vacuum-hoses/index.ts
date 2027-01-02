import * as THREE from 'three'
import { defineGame,draw,type GameContext } from '@/sdk'
import { box,ball,cylinder,mesh,mat } from '@/sdk/expansion-round'
import { BatchStage } from '@/sdk/batch-176-stage'
import { Logic } from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"吸塵聯合作戰","兩方吸塵競速｜多人隊軟管有限長")}
 private dust:THREE.Group[]=[];private cart=new THREE.Group();private hoses=new Map<string,THREE.Mesh>();private rings=new Map<string,THREE.Mesh>()
 private wands=new Map<string,THREE.Group>()
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.dustStart);this.arena(14,14,0xe4c7a0);for(let x=0;x<7;x++)for(let z=0;z<7;z++)if((x+z)%2===0)box(this.field,1.95,.035,1.95,0xddb68e,x*2-6,.01,z*2-6);for(const x of [-6.6,6.6]){box(this.field,.65,1.4,4,0x886e65,x,.7,-3);for(let j=0;j<4;j++)box(this.field,.35,.25,.5,0xe2ae62,x,1.55,-4.5+j)}
 for(const d of this.logic.dust){const q=new THREE.Group();q.position.set(d.x,.07,d.z);this.field.add(q);for(let j=0;j<3;j++)ball(q,.13+j*.025,0x887a73,(j-1)*.13,.07+j*.04,Math.sin(j*2)*.11);this.dust.push(q)}this.field.add(this.cart);box(this.cart,1.22,.6,1.05,0x437bc4,0,.45,0);cylinder(this.cart,.42,.45,0x8ac9eb,0,.9,0);for(const x of [-.55,.55])for(const z of [-.4,.4])ball(this.cart,.19,0x273548,x,.18,z);this.characters(.72);for(const id of this.logic.ids){const c=this.chars.get(id)!;const wand=new THREE.Group();c.gear.add(wand);wand.rotation.x=-.5;cylinder(wand,.05,1.15,0x9fb0c3,0,-.5,0);const nozzle=box(wand,.52,.16,.3,id===this.logic.solo?0xee8b69:0x6bbce9,0,-1.08,0);nozzle.rotation.x=.5;c.hold(wand,{aimed:true});this.wands.set(id,wand);const r=mesh(this.field,new THREE.TorusGeometry(this.logic.radius(id),.025,6,32),mat(id===this.logic.solo?0xed7865:0x59a5ed));r.rotation.x=Math.PI/2;this.rings.set(id,r);if(id!==this.logic.solo)this.hoses.set(id,cylinder(this.field,.06,1,0x61718b))}this.camPos.set(0,21,21);this.camLook.set(0,.5,0)}
 protected renderGame(_dt:number,now:number){this.cart.position.set(this.logic.cart.x,0,this.logic.cart.z);this.logic.dust.forEach((d,i)=>{const m=this.dust[i];if(this.started&&m.visible&&d.gone)this.particles.spawnDust(m.position.x,.15,m.position.z,3);m.visible=!d.gone;m.rotation.y=now*.8});for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,.08,p.z,now);const r=this.rings.get(id)!;r.position.set(p.x,.07,p.z);const hose=this.hoses.get(id);if(hose){const a=new THREE.Vector3(this.logic.cart.x,.6,this.logic.cart.z),b=this.wands.get(id)!.getWorldPosition(new THREE.Vector3()),delta=b.clone().sub(a);hose.position.copy(a.add(b).multiplyScalar(.5));hose.scale.y=Math.max(.03,delta.length());hose.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize())}}this.snapshot(now,{solo:this.logic.solo,cart:this.logic.cart,dust:this.logic.dust})}
 protected status(id:string){return (id===this.logic.solo?'大型吸嘴':'共用吸塵車｜軟管3公尺')+'｜已吸 '+this.logic.players[id].score+' 團'}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'單人大吸嘴 '+this.logic.total(0)+'　｜　多管隊 '+this.logic.total(1))}
 protected details() {
  const totals = ['大吸嘴 ' + this.logic.total(0) + ' 團', '多管隊 ' + this.logic.total(1) + ' 團']
  return Object.fromEntries(this.logic.ids.map(id => [id, totals[this.logic.side(id)]]))
 }
 protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"191-vacuum-hoses",thumbnail:"🧹",instructions:["單人使用大型吸嘴，多人隊共享中央吸塵車。","搖桿移動即可吸取附近灰塵；多人軟管最大長度有限，要協調移動方向。","清空房間或時間到，累積吸取量最多的隊伍勝。"],controller:{"type":"joystick"},scoring:{unit:"分"},create:ctx=>new Game(ctx)})
