import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"冰淇淋接球高塔","移動到冰球陰影位置接球。")}
private cones=new Map<string,THREE.Group>();private scoops=new Map<string,THREE.Mesh[]>();private drops:THREE.Mesh[]=[];private shadows:THREE.Mesh[]=[];private palette=[0xe98f91,0xf3d49b,0x9ecaa6,0xc2a8db,0x9fcee6,0xb58d75]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.spawnMs ?? 420) / 1000);this.arena(14,14,0xf1d9bc);for(let x=-5;x<=5;x+=2)for(let z=-5;z<=5;z+=2)box(this.field,1.97,.03,1.97,((x+z)%4===0)?0xeac5b8:0xe7d6bf,x,.02,z);for(const x of [-6.6,6.6])for(const z of [-6.3,6.3]){cylinder(this.field,.17,2.4,0x9d7c60,x,1.2,z);ball(this.field,.8,0xe8a7aa,x,2.55,z)}this.characters(.77);for(const id of this.logic.ids){const c=this.chars.get(id)!,g=new THREE.Group();c.root.add(g);g.position.set(.43,.75,.35);const cone=mesh(g,new THREE.ConeGeometry(.3,.7,12),mat(0xc5975f),0,0,0);cone.rotation.z=Math.PI;const a:THREE.Mesh[]=[];for(let i=0;i<24;i++)a.push(ball(g,.29,this.palette[i%6],0,.35+i*.35,0));this.cones.set(id,g);c.hold(g,{aimed:true,grip:new THREE.Vector3(0,-.12,0)});this.scoops.set(id,a)}for(let j=0;j<8;j++){this.drops.push(ball(this.field,.26,0xe98f91));const m=mesh(this.field,new THREE.TorusGeometry(.53,.04,6,24),mat(0x9b806d));m.rotation.x=Math.PI/2;this.shadows.push(m)}this.camPos.set(0,22,24);this.camLook.set(0,.7,0)}
private scoopFx=new Map<string,number>()
 protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,.05,p.z,now);this.scoops.get(id)!.forEach((m,i)=>m.visible=i<p.score);if(this.started&&p.score>(this.scoopFx.get(id)??0)){const m=this.scoops.get(id)![Math.min(p.score-1,this.scoops.get(id)!.length-1)];if(m){const v=m.getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y,v.z,0xffdfb4,6)}}this.scoopFx.set(id,p.score);this.cones.get(id)!.rotation.z=-p.vx*.05;this.cones.get(id)!.rotation.x=p.vz*.05}this.drops.forEach((m,i)=>{const q=this.logic.drops[i],s=this.shadows[i];m.visible=s.visible=!!q;if(q){m.position.set(q.x,.8+Math.max(0,q.at-now)*5,q.z);(m.material as THREE.MeshStandardMaterial).color.setHex(this.palette[q.color]);s.position.set(q.x,.06,q.z)}});this.snapshot(now,{drops:this.logic.drops})}
protected status(id:string){return '已接 '+this.logic.players[id].score+' 球｜堆越高越慢'}
protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'看地面落點｜冰球越多，移動慣性越大',960,126,28,'#fef08a')}

}
export default defineGame({gameId:"252-scoop-tower",thumbnail:"🍦",instructions:["移動到冰球陰影位置接球。","堆得越高，移動越慢且轉向更有慣性。","時間到球數最多勝。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
