import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"開合傘空中淘金","左右移動，按鍵開合雨傘。")}
private umbrellas=new Map<string,{root:THREE.Group;open:THREE.Mesh;closed:THREE.Mesh}>();private items:THREE.Group[]=[];private clouds:THREE.Group[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.spawnMs ?? 390) / 1000);for(const x of [-6.4,6.4]){cylinder(this.field,.29,12,0x78a68b,x,5,-1);for(let j=0;j<6;j++){const m=ball(this.field,.72,0x86bd9b,x+(x<0?.4:-.4),j*2-1,-1);m.scale.set(1.3,.38,.75)}}for(let j=0;j<7;j++){const g=new THREE.Group();this.field.add(g);for(let k=0;k<3;k++)ball(g,.72,0xd9e7ed,(k-1)*.65,k%2*.23,0);g.position.set((j%3-1)*3.6,0,-4);this.clouds.push(g)}for(const id of this.logic.ids){const c=this.character(id);c.root.scale.setScalar(.78);const g=new THREE.Group();c.root.add(g);cylinder(g,.035,1.0,0x6b7587,0,1.15,0);const color=this.ctx.player(id)?.hex??'#e4b775';const open=mesh(g,new THREE.SphereGeometry(.88,18,10,0,Math.PI*2,0,Math.PI/2),mat(color),0,1.65,0);open.scale.y=.58;const closed=mesh(g,new THREE.ConeGeometry(.17,.9,12),mat(color),0,1.47,0);c.hold(g,{aimed:true,grip:new THREE.Vector3(0,.72,0)});this.umbrellas.set(id,{root:g,open,closed})}for(let i=0;i<32;i++){const g=new THREE.Group();this.field.add(g);const coin=cylinder(g,.25,.085,0xf3c96e);coin.rotation.x=Math.PI/2;g.userData.coin=coin;g.userData.bag=ball(g,.32,0xd6a85d);const h=box(g,.55,.3,.35,0x65788e);g.userData.hammer=h;this.items.push(g)}this.camPos.set(0,7.7,23);this.camLook.set(0,5,0)}
private coinFx=new Map<string,number>()
 protected renderGame(_dt:number,now:number){for(const [i,id] of this.logic.ids.entries()){const p=this.logic.players[id],r=this.umbrellas.get(id)!;this.actor(id,p.x,4.8-p.z,(i-(this.logic.ids.length-1)/2)*.12,now);if(this.started&&p.score>(this.coinFx.get(id)??0)){const v=r.root.getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y+.6,v.z,0xffdc8c,8)}this.coinFx.set(id,p.score);r.open.visible=this.logic.opened[id];r.closed.visible=!r.open.visible;r.root.rotation.z=-p.dx*.16}this.items.forEach((g,i)=>{const q=this.logic.items[i];g.visible=!!q;if(q){g.position.set(q.x,5.6-q.z,.45);g.rotation.y=now*2;g.userData.coin.visible=q.value===1;g.userData.bag.visible=q.value===5;g.userData.hammer.visible=q.value===0}});this.clouds.forEach((g,i)=>g.position.y=((i*2.1+now*1.1)%13)-1);this.snapshot(now,{items:this.logic.items,opened:this.logic.opened,stun:this.logic.stun})}
protected status(id:string){return this.now<this.logic.stun[id]?'槌擊！暫停收集':this.logic.opened[id]?'開傘上升、可收集':'合傘下降、按鍵開傘'}
protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'開傘上升並接金幣｜合傘下降｜躲落槌',960,126,28,'#fef08a')}

}
export default defineGame({gameId:"258-parasol-drift",thumbnail:"☂️",instructions:["左右移動，按鍵開合雨傘。","開傘上升並收集金幣，合傘下降。","槌擊會強制合傘並暫停收集。"],controller:{"type":"joystick","actionButton":"開／合傘"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
