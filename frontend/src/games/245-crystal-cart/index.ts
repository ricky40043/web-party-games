import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {palmsOn} from '@/animations/holds'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"水晶礦車合力搬運","所有人以搖桿合力搬礦車。")}
private wagon=new THREE.Group();private claws:THREE.Group[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.stunMs ?? 700) / 1000);box(this.field,9,.35,14,0x807f91,0,-.2,0);for(const x of [-4.2,4.2]){box(this.field,.7,1.3,14,0x5b657e,x,.5,0);for(let j=0;j<7;j++){const m=mesh(this.field,new THREE.OctahedronGeometry(.46),mat(j%2?0x7dbccf:0xad94cc),x,1.2,j*1.8-5.4);m.scale.y=1.8}}for(let j=0;j<7;j++)box(this.field,7.2,.03,.06,0xaab3c0,0,.02,j*1.8-5.4);box(this.field,7.3,.06,1.1,0x83bd9b,0,.05,-5.8);this.field.add(this.wagon);box(this.wagon,1.35,.55,1.5,0x927557,0,.58,0);for(const x of [-.75,.75])for(const z of [-.52,.52])cylinder(this.wagon,.28,.16,0x40536c,x,.3,z).rotation.z=Math.PI/2;for(let i=0;i<7;i++){const m=mesh(this.wagon,new THREE.OctahedronGeometry(.29),mat([0x78ced8,0xc6a2e0,0x7ac9a5][i%3]),(i%3-1)*.36,.9+Math.floor(i/3)*.12,(Math.floor(i/3)-1)*.35);m.scale.y=1.7}for(const q of this.logic.claws){const g=new THREE.Group();this.field.add(g);g.position.z=q.z;cylinder(g,.33,.65,0x60788c,0,.3,0);box(g,.22,.22,.7,0xa2adbc,0,.63,0);for(const x of [-.21,.21])box(g,.15,.4,.32,0xe3b86e,x,.72,-.34);this.claws.push(g)}this.characters(.65);this.camPos.set(0,21,22);this.camLook.set(0,.3,0)}
private stunFx=0
 protected renderGame(_dt:number,now:number){const c=this.logic.cart;this.wagon.position.set(c.x,.02,c.z);if(this.started&&this.logic.stunUntil>now&&this.logic.stunUntil!==this.stunFx){this.stunFx=this.logic.stunUntil;this.particles.spawnSparks(c.x,.8,c.z,0xffb86c,12)}this.wagon.rotation.z=now<this.logic.stunUntil?.05*Math.sin(now*22):0;this.claws.forEach((m,i)=>{const q=this.logic.claws[i],active=this.logic.active(q,now);m.position.x=active?q.x:Math.sign(q.x)*3.65;m.rotation.y=q.x>0?-Math.PI/2:Math.PI/2});for(const [i,id] of this.logic.ids.entries()){const a=i*Math.PI*2/this.logic.ids.length;this.actor(id,c.x+Math.sin(a)*1.05,.05,c.z+Math.cos(a)*1.12,now);const ch=this.chars.get(id)!;ch.setFacing(a+Math.PI);palmsOn(ch,this.wagon.getWorldPosition(new THREE.Vector3()),.73,.74,.24)}this.snapshot(now,{cart:c,claws:this.logic.claws,stunUntil:this.logic.stunUntil})}
 protected details() {
  const text = `全隊運送 ${Math.round(Math.max(0, Math.min(100, (5 - this.logic.cart.z) / 10.65 * 100)))}%`
  return Object.fromEntries(this.logic.ids.map(id => [id, text]))
 }
protected status(_id:string){return this.now<this.logic.stunUntil?'礦車暫停！':'同方向推礦車｜避開伸縮鉗'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'合力運送水晶｜'+Math.round(Math.max(0,Math.min(100,(5-this.logic.cart.z)/10.65*100)))+'%')}

}
export default defineGame({gameId:"245-crystal-cart",thumbnail:"💎",instructions:["所有人以搖桿合力搬礦車。","方向相反會互相抵消，避開伸縮機械鉗。","搬到終點即成功。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
