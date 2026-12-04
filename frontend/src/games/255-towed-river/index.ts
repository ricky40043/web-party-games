import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"牽引河道淘金","左右移動船身，收取順流金幣。")}
private boats=new Map<string,THREE.Group>();private ropes=new Map<string,THREE.Mesh>();private items:THREE.Group[]=[];private waves:THREE.Mesh[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration);box(this.field,11,.2,15,0x65afcb,0,-.18,0);for(const x of [-6.2,6.2]){box(this.field,1.5,.6,15,0x91af83,x,.02,0);for(let j=0;j<7;j++){cylinder(this.field,.15,1.2,0x967657,x,.6,-6+j*2);ball(this.field,.56,0x659a73,x,1.35,-6+j*2)}}for(let i=0;i<18;i++)this.waves.push(box(this.field,1.1,.025,.05,0xa0d4df,(i%6-2.5)*1.6,.02,0));for(const id of this.logic.ids){const g=new THREE.Group();this.field.add(g);const b=ball(g,.65,id===this.logic.solo?0xe38d78:0x83b99d,0,.22,0);b.scale.set(.85,.42,1.35);box(g,.65,.12,.92,0xe3cba0,0,.4,0);this.character(id,g,0,.46,0).root.scale.setScalar(.67);this.boats.set(id,g);if(id!==this.logic.solo)this.ropes.set(id,cylinder(this.field,.022,1,0xe4d3ae))}for(let j=0;j<20;j++){const g=new THREE.Group();this.field.add(g);const c=cylinder(g,.26,.09,0xf3ca62,0,.2,0);c.rotation.x=Math.PI/2;g.userData.coin=c;const log=cylinder(g,.19,1,0x95704c,0,.19,0);log.rotation.z=Math.PI/2;g.userData.log=log;this.items.push(g)}this.camPos.set(0,21,22);this.camLook.set(0,.1,0)}
protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id],g=this.boats.get(id)!;g.position.set(p.x,.05,this.logic.lane(id));g.rotation.z=-p.dx*.12;this.chars.get(id)!.setAnimation(now<this.logic.stun[id]?'hit':'idle')}const a=this.boats.get(this.logic.solo)!.position.clone().add(new THREE.Vector3(0,.16,.3));for(const id of this.logic.crew){const b=this.boats.get(id)!.position.clone().add(new THREE.Vector3(0,.16,-.3)),v=b.clone().sub(a),r=this.ropes.get(id)!;r.position.copy(a.clone().add(b).multiplyScalar(.5));r.scale.y=v.length();r.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize())}this.items.forEach((m,i)=>{const q=this.logic.items[i];m.visible=!!q;if(q){m.position.set(q.x,.05,q.z);m.userData.coin.visible=q.value>0;m.userData.coin.scale.setScalar(q.value===3?1.4:1);m.userData.log.visible=q.value===0}});this.waves.forEach((m,i)=>m.position.z=((Math.floor(i/6)*4.5+now*3.4)%13.5)-6.5);this.snapshot(now,{items:this.logic.items,solo:this.logic.solo,stun:this.logic.stun})}
protected status(id:string){return (id===this.logic.solo?'領航船':'拖曳船')+'｜'+(this.now<this.logic.stun[id]?'撞木頭暈眩':'左右移動收金幣')}
protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'領航船 '+this.logic.total(0)+'｜拖曳隊 '+this.logic.total(1)+'（隊伍分數正規化）',960,126,26,'#fef08a')}
protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"255-towed-river",thumbnail:"🛶",instructions:["左右移動船身，收取順流金幣。","領船先接觸物品，拖曳船接剩餘金幣。","避開木頭，金袋值3分，隊伍分數正規化。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
