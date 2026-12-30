import { createTree } from '@/sdk/three/stage'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"牽引河道淘金","左右移動船身，收取順流金幣。")}
private boats=new Map<string,THREE.Group>();private ropes=new Map<string,THREE.Mesh>();private items:THREE.Group[]=[];private waves:THREE.Mesh[]=[]
private buildRiver(){
 const water=new THREE.PlaneGeometry(11,15,32,1)
 const colors:number[]=[]
 const deep=new THREE.Color(0x167da1),shore=new THREE.Color(0x73dbcc)
 for(let i=0;i<water.attributes.position.count;i++){
  const edge=Math.abs(water.attributes.position.getX(i))/5.5
  colors.push(...deep.clone().lerp(shore,edge**3).toArray())
 }
 water.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
 const river=new THREE.Mesh(water,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.36}))
 river.rotation.x=-Math.PI/2
 river.position.y=-.07
 river.receiveShadow=true
 river.userData.skipDetailedPbr=true
 this.field.add(river)
 for(let i=0;i<28;i++){
  const ripple=box(this.field,.18+(i*13%17)*.03,.012,.04,0x84d4da,(i*1.73%10.4)-5.2,-.055,0)
  ripple.rotation.y=Math.sin(i)*.14
  this.waves.push(ripple)
 }
}
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.spawnMs ?? 430) / 1000);this.buildRiver();for(const x of [-6.2,6.2]){box(this.field,1.5,.6,15,0x91af83,x,.02,0);for(let j=0;j<7;j++){this.field.add(createTree(x,-6+j*2,.45))}}for(const id of this.logic.ids){const g=new THREE.Group();this.field.add(g);const b=ball(g,.65,id===this.logic.solo?0xe38d78:0x83b99d,0,.22,0);b.scale.set(.85,.42,1.35);box(g,.65,.12,.92,0xe3cba0,0,.4,0);const c=this.character(id,g,0,.46,0);c.root.scale.setScalar(.67);c.setFacing(Math.PI);this.boats.set(id,g);if(id!==this.logic.solo)this.ropes.set(id,cylinder(this.field,.022,1,0xe4d3ae))}for(let j=0;j<20;j++){const g=new THREE.Group();this.field.add(g);const c=cylinder(g,.26,.09,0xf3ca62,0,.2,0);c.rotation.x=Math.PI/2;g.userData.coin=c;const log=cylinder(g,.19,1,0x95704c,0,.19,0);log.rotation.z=Math.PI/2;g.userData.log=log;this.items.push(g)}this.camPos.set(0,21,22);this.camLook.set(0,.1,0)}
protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id],g=this.boats.get(id)!;g.position.set(p.x,.05,this.logic.lane(id));g.rotation.z=-p.dx*.12;this.chars.get(id)!.setAnimation(now<this.logic.stun[id]?'hit':'idle')}const a=this.boats.get(this.logic.solo)!.position.clone().add(new THREE.Vector3(0,.16,.3));for(const id of this.logic.crew){const b=this.boats.get(id)!.position.clone().add(new THREE.Vector3(0,.16,-.3)),v=b.clone().sub(a),r=this.ropes.get(id)!;r.position.copy(a.clone().add(b).multiplyScalar(.5));r.scale.y=v.length();r.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize())}this.items.forEach((m,i)=>{const q=this.logic.items[i];m.visible=!!q;if(q){m.position.set(q.x,.05,q.z);m.userData.coin.visible=q.value>0;m.userData.coin.scale.setScalar(q.value===3?1.4:1);m.userData.log.visible=q.value===0}});this.waves.forEach((m,i)=>{m.position.z=(i*5.81+now*(2.8+.4*Math.sin(i)))%14.8-7.4;m.scale.x=.9+.3*Math.sin(i+now*3)});this.snapshot(now,{items:this.logic.items,solo:this.logic.solo,stun:this.logic.stun})}
protected status(id:string){return (id===this.logic.solo?'領航船':'拖曳船')+'｜'+(this.now<this.logic.stun[id]?'撞木頭暈眩':'左右移動收金幣')}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'領航船 '+this.logic.total(0)+'｜拖曳隊 '+Number(this.logic.crewScore().toFixed(2))+'（隊伍分數正規化）',26)}
 protected details() {
  const g = this.logic
  const totals = ['領航船 ' + g.total(0) + ' 分', '拖曳隊折算 ' + Number(g.crewScore().toFixed(2)) + ' 分']
  return Object.fromEntries(g.ids.map(id => [id, totals[g.side(id)]]))
 }
 protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"255-towed-river",thumbnail:"🛶",instructions:["左右移動船身，收取順流金幣。","領船先接觸物品，拖曳船接剩餘金幣。","避開木頭，金袋值3分，隊伍分數正規化。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
