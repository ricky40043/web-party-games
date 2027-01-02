import * as THREE from 'three'
import { defineGame,draw,type GameContext } from '@/sdk'
import { box,ball } from '@/sdk/expansion-round'
import { BatchStage } from '@/sdk/batch-176-stage'
import { Logic } from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"空地包裹爭奪","空中隊可偷包裹｜地面隊自動搬貨")}
 private packages:THREE.Group[]=[];private drone=new THREE.Group();private rotors:THREE.Group[]=[]
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.extraParcels);this.arena(14,14,0x9aa9b7);for(const [side,x] of [-5.7,5.7].entries()){const color=side===0?0xf17b76:0x579edc;box(this.field,2.2,.12,12,color,x,.05,0);
   // 貨車停在交貨帶後方，保留整條交貨帶給玩家通行。
   box(this.field,2.6,.42,4.4,0x9aa9b7,x,-.25,-9.2)
   box(this.field,2.2,1.4,3.4,color,x,.9,-9.5)
   box(this.field,1.9,.9,1.2,0xf4efe5,x,.62,-7.6)
   for(const z of [-10.5,-8.5])for(const xx of [-.8,.8])ball(this.field,.28,0x303b4a,x+xx,.3,z)
   for(let j=0;j<6;j++)box(this.field,.22,.04,.65,0xf6e7a9,x+(side===0?1.1:-1.1),.14,j*1.7-4.2)}
 for(const q of this.logic.parcels){const g=new THREE.Group();this.field.add(g);g.position.set(q.x,.22,q.z);box(g,.44,.4,.46,0xc58c55);box(g,.10,.405,.465,0xf2c488);box(g,.14,.10,.47,0xf2c488);this.packages.push(g)}this.characters(.66);this.chars.get(this.logic.solo)!.setRole('drive');this.field.add(this.drone);box(this.drone,1.1,.3,.8,0xf17b76);for(const x of [-.72,.72])for(const z of [-.58,.58]){box(this.drone,.13,.12,1.1,0x526477,x*.65,0,z*.65).rotation.y=x*z>0?.8:-.8;const r=new THREE.Group();this.drone.add(r);r.position.set(x,.23,z);box(r,1.1,.045,.13,0x2c3d52);box(r,.13,.045,1.1,0x2c3d52);this.rotors.push(r)}this.camPos.set(0,21,22);this.camLook.set(0,.5,0)}
 protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,id===this.logic.solo?1.3:.05,p.z,now)}const solo=this.logic.players[this.logic.solo];this.drone.position.set(solo.x,1.3,solo.z);this.drone.rotation.y=Math.atan2(solo.fx,solo.fz);this.rotors.forEach((r,i)=>r.rotation.y=now*28*(i%2?1:-1));this.logic.parcels.forEach((q,i)=>{const m=this.packages[i];if(this.started&&m.visible&&q.gone){const v=m.getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y+.2,v.z,0xffd36d,9)}m.visible=!q.gone;if(q.owner){const p=this.logic.players[q.owner],j=this.logic.held(q.owner).indexOf(q);m.position.set(p.x,q.owner===this.logic.solo?.72-j*.36:.75+j*.44,p.z+.35)}else m.position.set(q.x,.23,q.z)});this.snapshot(now,{solo:this.logic.solo,parcels:this.logic.parcels})}
 protected status(id:string){return (id===this.logic.solo?'無人機：可偷取｜紅區交貨':'地面搬運：自動拾取｜藍區交貨')+'｜'+this.logic.held(id).length+'/2'}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'紅隊交貨 '+this.logic.total(0)+'　｜　藍隊交貨 '+this.logic.total(1))}
 protected teams(){return this.logic.teamOf}
 protected details() {
  return Object.fromEntries(this.logic.ids.map(id => {
   const side = this.logic.side(id)
   return [id, (side === 0 ? '紅隊 ' : '藍隊 ') + this.logic.total(side) + ' 件']
  }))
 }
}
export default defineGame({gameId:"192-drone-parcels",thumbnail:"📦",instructions:["地面隊靠近包裹自動拾取，每人最多兩件，到藍色裝貨區交貨。","無人機靠近包裹或搬運者按取貨，到紅色裝貨區按交貨。","時間到，交貨件數最多的隊伍勝；未交貨不計分。"],controller:{"type":"joystick","actionButton":"取／交貨"},scoring:{unit:"分"},create:ctx=>new Game(ctx)})
