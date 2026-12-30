import * as THREE from 'three'
import { defineGame,draw,three,type GameContext } from '@/sdk'
import { box,ball,cylinder,mesh,mat } from '@/sdk/expansion-round'
import { BatchStage } from '@/sdk/batch-176-stage'
import { Logic } from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"空降彈羽球攻防","靠近降落彈再揮拍｜打過球網")}
 private bombs:THREE.Group[]=[];private marks:THREE.Mesh[]=[];private blasts:THREE.Mesh[]=[]
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.respawnMs ?? 650) / 1000);this.arena(14,12,0x7dc3aa);box(this.field,6,.05,10,0xf0a198,-3.15,.05,0);box(this.field,6,.05,10,0x8ec7ee,3.15,.05,0);for(const x of [-6.1,0,6.1])box(this.field,.06,.08,10,0xf7f5ea,x,.12,0);for(const z of [-5,5])box(this.field,12.2,.08,.06,0xf7f5ea,0,.12,z);for(const z of [-5.1,5.1])cylinder(this.field,.09,2.8,0xece4d3,0,1.4,z);for(let i=0;i<21;i++)box(this.field,.04,1.35,.027,0x637f91,0,1.65,i*.5-5);for(let j=0;j<6;j++)box(this.field,.035,.027,10,0x637f91,0,1+j*.27,0)
 for(const b of this.logic.bombs){const g=new THREE.Group();this.field.add(g);g.position.set(b.x,4,b.z);ball(g,.25,0x27384d);box(g,.055,.18,.055,0xf69251,.10,.25,0);const canopy=mesh(g,new THREE.SphereGeometry(.5,12,8,0,Math.PI*2,0,Math.PI/2),mat(0xf7d268),0,.65,0);canopy.scale.y=.6;for(const x of [-.33,.33])for(const z of [-.23,.23]){const line=cylinder(g,.013,.55,0xe9e1d0,x*.62,.37,z*.6);line.rotation.z=-x*.8}this.bombs.push(g);const mark=mesh(this.field,new THREE.TorusGeometry(.42,.035,6,20),mat(0xfce16a),b.x,.15,b.z);mark.rotation.x=Math.PI/2;this.marks.push(mark);const blast=ball(this.field,.6,0xf6bd63);blast.visible=false;this.blasts.push(blast)}this.characters(.74);for(const id of this.logic.ids){const c=this.chars.get(id)!;const r=id===this.logic.solo?.57:.32;const racket=new THREE.Group();c.root.add(racket);box(racket,.08,.6,.08,0x6b778e,0,.2,0);mesh(racket,new THREE.TorusGeometry(r,.055,8,24),mat(id===this.logic.solo?0xf7b861:0x78b8e8),0,.45+r,0);c.hold(racket,{turn:three.HOLD_UPRIGHT})}this.camPos.set(0,19,23);this.camLook.set(0,1.0,0)}
 protected renderGame(_dt:number,now:number){this.logic.bombs.forEach((b,i)=>{const m=this.bombs[i],mark=this.marks[i],blast=this.blasts[i],remain=b.land-now,flight=b.owner?Math.min(1,Math.max(0,(now-b.spawn)/.6)):1;m.visible=b.active&&remain<=2.2;m.position.set(b.x*(2*flight-1),.26+Math.max(0,remain)*2.1+Math.sin(Math.PI*flight)*1.8,b.z);mark.visible=m.visible;mark.position.set(b.x,.15,b.z);mark.scale.setScalar(.8+.15*Math.max(0,remain));blast.visible=!b.active&&b.spawn>now;blast.position.set(b.x,.32,b.z);blast.scale.setScalar(blast.visible?Math.max(.15,(b.spawn-now)*1.8):.1)});for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,.12,p.z,now)}this.snapshot(now,{solo:this.logic.solo,bombs:this.logic.bombs})}
 protected status(id:string){return (id===this.logic.solo?'大拍｜最多4顆':'小拍｜一次1顆')+'｜靠近黃色落點'}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'大拍隊 '+this.logic.total(0)+'　｜　小拍隊 '+this.logic.total(1))}
 protected teams(){return this.logic.teamOf}
 protected details() {
  return Object.fromEntries(this.logic.ids.map(id => {
   const side = this.logic.side(id)
   return [id, (side === 0 ? '大拍隊 ' : '小拍隊 ') + this.logic.total(side) + ' 分']
  }))
 }
}
export default defineGame({gameId:"195-bomb-racket",thumbnail:"🏸",instructions:["炸彈從空中落到兩方場地，靠近落點並在最後1.6秒內揮拍。","單人巨拍最多一次回擊4顆，多人小拍每次只能回擊1顆。","炸彈在己方落地給對手分數；30秒後分數較多的一方勝。"],controller:{"type":"joystick","actionButton":"揮拍"},scoring:{unit:"分"},create:ctx=>new Game(ctx)})
