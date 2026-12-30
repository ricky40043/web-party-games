import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {ropePins} from '@/animations/holds'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"河川同步抬網","等魚游進共享漁網。")}
private net=new THREE.Group();private fishes:THREE.Group[]=[];private ropes:THREE.Mesh[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.fishIntervalMs ?? 280) / 1000);this.arena(15,13,0x73a8b5);box(this.field,14,.1,7.4,0x59b4c9,0,.06,0);for(const z of [-4.5,4.5])box(this.field,14,.35,2.2,0x9ab782,0,.12,z);this.field.add(this.net);for(let j=0;j<=12;j++)box(this.net,.025,.025,3.2,0xf3ecda,(j-6)*.4,.15,0);for(let j=0;j<=8;j++)box(this.net,4.8,.025,.025,0xf3ecda,0,.15,(j-4)*.4);for(const x of [-2.4,2.4])box(this.net,.09,.09,3.2,0xe0b972,x,.17,0);for(const z of [-1.6,1.6])box(this.net,4.8,.09,.09,0xe0b972,0,.17,z);for(let j=0;j<32;j++){const g=new THREE.Group();this.field.add(g);const m=ball(g,.25,0x72c7d8);m.scale.set(1.5,.8,1);g.userData.body=m;mesh(g,new THREE.ConeGeometry(.16,.28,3),mat(0x72c7d8),-.43,0,0).rotation.z=Math.PI/2;ball(g,.045,0x35435d,.23,.06,.15);this.fishes.push(g)}for(const [i,id] of this.logic.ids.entries()){const a=i*2*Math.PI/this.logic.ids.length;this.character(id,this.field,Math.sin(a)*4.1,.2,Math.cos(a)*4.1).root.scale.setScalar(.76);this.ropes.push(cylinder(this.field,.025,1,0xf6e8cb))}this.camPos.set(0,18,22);this.camLook.set(0,.2,0)}
private catchFx=0
 protected renderGame(_dt:number,now:number){if(this.started&&this.logic.total>this.catchFx){const v=this.net.getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y+.3,v.z,0xa1e7ff,14);this.particles.spawnConfetti(v.x,v.y+1,v.z,10)}this.catchFx=this.logic.total;const f=Math.max(0,Math.min(1,(this.logic.liftUntil-now)/.65)),height=Math.sin(f*Math.PI)*1.7;this.net.position.y=height;this.fishes.forEach((g,i)=>{const q=this.logic.fish[i];g.visible=!!q;if(q){g.position.set(q.x,.25+Math.sin(now*9+i)*.035,q.z);(g.userData.body.material as THREE.MeshStandardMaterial).color.setHex(q.value===3?0xf4c65b:0x80d1da)}});for(const [i,id] of this.logic.ids.entries()){const c=this.chars.get(id)!,r=this.ropes[i],a=i*2*Math.PI/this.logic.ids.length,v=new THREE.Vector3(Math.sin(a)*2.4,height+.2,Math.cos(a)*1.6),p=c.root.position.clone().add(new THREE.Vector3(-Math.sin(a)*.38,.82,-Math.cos(a)*.38)),delta=v.clone().sub(p);r.position.copy(p.clone().add(v).multiplyScalar(.5));r.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.clone().normalize());r.scale.y=delta.length();c.setFacing(a+Math.PI);c.pin(ropePins(this.field.localToWorld(p.clone()),this.field.localToWorld(v.clone())));c.setAnimation(this.logic.pending.includes(id)||f>0?'attack':'idle')}this.snapshot(now,{fish:this.logic.fish,pending:this.logic.pending,coolUntil:this.logic.coolUntil,total:this.logic.total})}
 protected details() {
  const text = `全隊 ${this.logic.total} 分`
  return Object.fromEntries(this.logic.ids.map(id => [id, text]))
 }
protected status(id:string){return this.now<this.logic.coolUntil?'等待網下降':this.logic.pending.includes(id)?'已抬網｜等隊友':'與所有人同時按抬網'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'合作捕魚 '+this.logic.total+' 分｜同步 '+this.logic.pending.length+'/'+this.logic.ids.length)}

}
export default defineGame({gameId:"233-river-net-sync",thumbnail:"🐟",instructions:["等魚游進共享漁網。","全員在0.55秒內同時按抬網。","普通魚1分，金魚3分。"],controller:{"type":"joystick","actionButton":"抬網"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
