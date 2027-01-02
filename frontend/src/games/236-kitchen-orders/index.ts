import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"餐廳食材接單","看手機訂單，移到對應食材站按取放。")}
private cargo=new Map<string,THREE.Mesh>();private signs:THREE.Mesh[]=[];private trolley=new THREE.Group();private palette=[0xe77f72,0x78bb82,0xe6b961];private names=['番茄','生菜','培根']
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.cartStunMs ?? 650) / 1000);this.arena(14,13,0xe1d3b8);for(let x=-6;x<=6;x+=2)for(let z=-5;z<=5;z+=2)box(this.field,1.96,.025,1.96,(x+z)%4?0xeadfc8:0xc6b7a2,x,.02,z);this.logic.stations.forEach((q,i)=>{box(this.field,2,.75,1.35,0x8d735c,q.x,.38,q.z);box(this.field,2.1,.1,1.45,0xf7eee0,q.x,.8,q.z);for(let j=0;j<5;j++){const m=ball(this.field,.23,this.palette[i],q.x+(j-2)*.34,.98,q.z);m.scale.set(1,i===2?.35:.8,1)}});for(let s=0;s<2;s++){const q=this.logic.counter(s);box(this.field,2.1,.85,1.5,s===0?0xd58a80:0x83b6d7,q.x,.42,q.z);box(this.field,2.2,.12,1.6,0xf6eed7,q.x,.9,q.z);this.signs.push(ball(this.field,.39,this.palette[s],q.x,1.65,q.z));box(this.field,.08,.75,.08,0x62768b,q.x,1.25,q.z)}this.field.add(this.trolley);box(this.trolley,1.35,.15,.75,0xa7b8c6,0,.55,0);for(const x of [-.48,.48])for(const z of [-.24,.24])ball(this.trolley,.16,0x4e6179,x,.2,z);for(let j=0;j<3;j++)cylinder(this.trolley,.27,.055,0xf9eee0,0,.66+j*.06,0);this.characters(.75);for(const id of this.logic.ids){const m=ball(this.chars.get(id)!.root,.24,0xffffff,.34,.75,.3);this.cargo.set(id,m)}this.camPos.set(0,20,23);this.camLook.set(0,.55,0)}
private deliveryFx=new Map<string,number>()
 protected renderGame(_dt:number,now:number){const q=this.logic.cart(now);this.trolley.position.set(q.x,0,q.z);for(let s=0;s<2;s++)(this.signs[s].material as THREE.MeshStandardMaterial).color.setHex(this.palette[this.logic.orders[s]]);for(const id of this.logic.ids){const p=this.logic.players[id],k=this.logic.carry[id],m=this.cargo.get(id)!;this.actor(id,p.x,.06,p.z,now);if(this.started&&p.score>(this.deliveryFx.get(id)??0))this.particles.spawnConfetti(p.x,1.2,p.z,12);this.deliveryFx.set(id,p.score);m.visible=k>=0;if(k>=0)(m.material as THREE.MeshStandardMaterial).color.setHex(this.palette[k])}this.snapshot(now,{orders:this.logic.orders,carry:this.logic.carry,teamOf:this.logic.teamOf,stations:this.logic.stations,cart:q})}
protected status(id:string){const s=this.logic.teamOf[id],k=this.logic.carry[id];return '訂單：'+this.names[this.logic.orders[s]]+'｜'+(k<0?'前往取料':'持有 '+this.names[k])}
protected visual(id:string){return {kind:'text' as const,title:'目前訂單',text:this.status(id)}}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'紅隊：'+this.names[this.logic.orders[0]]+'｜藍隊：'+this.names[this.logic.orders[1]],27)}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"236-kitchen-orders",thumbnail:"🍅",instructions:["看手機訂單，移到對應食材站按取放。","搬回己方櫃台交付；拿錯可回原站放回。","避開服務車，時間到得分較多隊勝。"],controller:{"type":"joystick","actionButton":"取放"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
