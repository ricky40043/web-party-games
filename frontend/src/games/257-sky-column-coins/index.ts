import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"高柱落槌淘金","收集落下的金幣及金袋。")}
private objects:THREE.Group[]=[];private shadows:THREE.Mesh[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.spawnMs ?? 450) / 1000);cylinder(this.field,5.35,7,0x718798,0,-3.7,0);cylinder(this.field,5.35,.35,0x9cb0b7,0,-.17,0);for(let i=0;i<40;i++){const a=i*Math.PI/20;box(this.field,.12,.035,.3,0xe9d5a0,Math.sin(a)*5.16,.03,Math.cos(a)*5.16).rotation.y=a}for(let j=0;j<9;j++){const g=new THREE.Group();this.field.add(g);const coin=cylinder(g,.29,.09,0xf0c65e,0,.3,0);coin.rotation.x=Math.PI/2;g.userData.coin=coin;const hammer=new THREE.Group();g.add(hammer);box(hammer,.12,.9,.12,0xb18e60,0,.47,0);box(hammer,.75,.36,.38,0x657a90,0,.88,0);g.userData.hammer=hammer;const bag=ball(g,.36,0xd5a85e,0,.35,0);bag.scale.y=1.25;g.userData.bag=bag;this.objects.push(g);const m=mesh(this.field,new THREE.TorusGeometry(.65,.05,6,24),mat(0xf2c66c));m.rotation.x=Math.PI/2;this.shadows.push(m)}this.characters(.78);this.camPos.set(0,19,23);this.camLook.set(0,-.3,0)}
private coinFx=new Map<string,number>()
 protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id],h=this.logic.height(id,now);if(this.started&&p.score>(this.coinFx.get(id)??0))this.particles.spawnSparks(p.x,h+.7,p.z,0xffdc78,8);this.coinFx.set(id,p.score);this.actor(id,p.x,p.out?-Math.min(5,(now-p.hit)*5):.04+h,p.z,now);if(h>.1&&!p.out)this.chars.get(id)!.setAnimation('jump')}this.objects.forEach((g,i)=>{const q=this.logic.drops[i],s=this.shadows[i];g.visible=s.visible=!!q;if(q){g.position.set(q.x,.15+Math.max(0,q.at-now)*7,q.z);g.rotation.y=now*3;g.userData.coin.visible=q.value===1;g.userData.bag.visible=q.value===5;g.userData.hammer.visible=q.value===0;s.position.set(q.x,.04,q.z);(s.material as THREE.MeshStandardMaterial).color.setHex(q.value?0xf4c769:0xe18279)}});this.snapshot(now,{drops:this.logic.drops,jump:this.logic.jump})}
protected status(id:string){return this.logic.players[id].out?'跌落｜金幣歸零':'收集金幣｜跳躍躲落槌｜不要跌落'}
protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'金幣1分／金袋5分｜落槌會推向邊緣',960,126,28,'#fef08a')}

}
export default defineGame({gameId:"257-sky-column-coins",thumbnail:"🪙",instructions:["收集落下的金幣及金袋。","跳躍避開落槌；被槌擊會向外滑。","跌落石柱金幣全部歸零。"],controller:{"type":"joystick","actionButton":"跳躍"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
