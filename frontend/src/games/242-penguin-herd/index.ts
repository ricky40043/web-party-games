import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"雪地幼鳥歸巢","靠近幼鳥時牠會往反方向跑。")}
private birds:THREE.Group[]=[]
private bird(root:THREE.Group,r:number){const m=ball(root,r,0x40536a,0,r,0);m.scale.y=1.25;const belly=ball(root,r*.7,0xf4eee1,0,r*.91,r*.5);belly.scale.set(1,1.2,.5);ball(root,r*.7,0x40536a,0,r*2,0);for(const x of [-.25,.25])ball(root,r*.13,0xf4eee1,x*r,r*2.08,r*.6);const beak=mesh(root,new THREE.ConeGeometry(r*.23,r*.55,6),mat(0xe8b45e),0,r*1.88,r*.7);beak.rotation.x=Math.PI/2;for(const x of [-.5,.5]){const wing=ball(root,r*.32,0x40536a,x*r*1.45,r,0);wing.scale.set(.6,1.65,.8);const foot=ball(root,r*.33,0xd9aa58,x*r,r*.12,r*.45);foot.scale.set(1,.35,1.4)}}
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.birdCount);this.arena(14,14,0xdcecf2);for(const x of [-5.8,5.8])box(this.field,.36,.62,12,0x9ab9cc,x,.3,0);box(this.field,11.6,.62,.36,0x9ab9cc,0,.3,-5.8);for(const x of [-3.55,3.55])box(this.field,4.65,.62,.36,0x9ab9cc,x,.3,5.3);box(this.field,2.45,.05,1.5,0xb4d9cf,0,.05,5.9);const parent=new THREE.Group();this.field.add(parent);parent.position.set(0,.05,6.65);this.bird(parent,.54);for(let i=0;i<this.logic.birds.length;i++){const g=new THREE.Group();this.field.add(g);this.bird(g,.26);this.birds.push(g)}this.characters(.72);this.camPos.set(0,21,23);this.camLook.set(0,.3,0)}
private homeFx=new Set<number>()
 protected renderGame(_dt:number,now:number){this.birds.forEach((m,i)=>{const q=this.logic.birds[i],x=q.home?(i%4-1.5)*.47:q.x,z=q.home?5.85+Math.floor(i/4)*.35:q.z;const dx=x-m.position.x,dz=z-m.position.z;if(Math.hypot(dx,dz)>.01)m.rotation.y=Math.atan2(dx,dz);m.position.set(x,.05+(!q.home?.035*Math.sin(now*15+i):0),z);if(this.started&&q.home&&!this.homeFx.has(i)){this.homeFx.add(i);this.particles.spawnSparks(x,.5,z,0xdff7ff,8)}});for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,.06,p.z,now)}this.snapshot(now,{birds:this.logic.birds})}
 protected details() {
  const text = `全隊歸巢 ${this.logic.birds.filter(q => q.home).length}/${this.logic.birds.length} 隻`
  return Object.fromEntries(this.logic.ids.map(id => [id, text]))
 }
protected status(_id:string){return '已歸巢 '+this.logic.birds.filter(q=>q.home).length+'/'+this.logic.birds.length+'｜從後方驅趕'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'合作歸巢 '+this.logic.birds.filter(q=>q.home).length+'/'+this.logic.birds.length+'｜南方中央出口',27)}

}
export default defineGame({gameId:"242-penguin-herd",thumbnail:"🐧",instructions:["靠近幼鳥時牠會往反方向跑。","合力從後方驅趕到南方中央出口。","60秒內讓所有幼鳥歸巢。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
