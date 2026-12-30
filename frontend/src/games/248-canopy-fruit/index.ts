import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {pinOn} from '@/animations/core/limb-pin'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"雙層樹冠接果","左右移動接水果，避開刺球。")}
private fruit:THREE.Group[]=[];private baskets=new Map<string,THREE.Group>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.fruitIntervalMs ?? 550) / 1000);box(this.field,14,.35,9,0x89ae83,0,-.18,0);for(const x of [-6.2,6.2]){cylinder(this.field,.5,7.6,0x926e4f,x,3.8,-1);for(let j=0;j<4;j++)ball(this.field,1.4,0x5c9e75,x+(j%2?-.8:.8),7.3+Math.floor(j/2)*.5,-1)}for(const y of [.2,3.2]){box(this.field,12,.28,2.4,0x9b7851,0,y,0);for(const x of [-5.8,5.8])box(this.field,.18,.8,2.5,0xc5a77a,x,y+.4,0)}for(const id of this.logic.ids){const c=this.character(id);c.root.scale.setScalar(.8);const b=new THREE.Group();c.gear.add(b);cylinder(b,.36,.24,0xc49b63,0,.12,0);cylinder(b,.42,.08,0xe1be88,0,.26,0);b.position.set(0,.76,.36);this.baskets.set(id,b)}for(let i=0;i<12;i++){const g=new THREE.Group();this.field.add(g);const f=ball(g,.25,0xe88570);g.userData.f=f;box(g,.06,.13,.06,0x6f8f5e,0,.27,0);const spike=mesh(g,new THREE.OctahedronGeometry(.34),mat(0x55667b));g.userData.spike=spike;this.fruit.push(g)}this.camPos.set(0,12,23);this.camLook.set(0,3.2,0)}
private catchFx=new Map<string,number>()
 protected renderGame(_dt:number,now:number){for(const [i,id] of this.logic.ids.entries()){const p=this.logic.players[id];this.actor(id,p.x,this.logic.level(id)===0?3.38:.38,(i%2-.5)*.85,now);if(this.started&&p.score>(this.catchFx.get(id)??0)){const v=this.baskets.get(id)!.getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y+.4,v.z,0xffd687,7)}this.catchFx.set(id,p.score);const c=this.chars.get(id)!,b=this.baskets.get(id)!,y=Math.min(.76,(c.shoulderHeight??1.1)/.8*.62);b.position.y+=(y-b.position.y)*.08;const hand=(x:number)=>pinOn(c.gear,{x:x*.4,y:b.position.y+.14,z:.32},{fingers:{x:0,y:-.2,z:1},palm:{x:-x,y:.25,z:0},fist:.35});c.pin({leftHand:hand(1),rightHand:hand(-1)});this.baskets.get(id)!.rotation.z=now<this.logic.stun[id]?.25*Math.sin(now*18):0}this.fruit.forEach((m,i)=>{const q=this.logic.fruits[i];m.visible=!!q;if(q){m.position.set(q.x,(q.level===0?4.25:1.25)+Math.max(0,q.at-now)*5,0);m.userData.f.visible=!!q.kind;m.userData.spike.visible=!q.kind}});this.snapshot(now,{fruits:this.logic.fruits,level:Object.fromEntries(this.logic.ids.map(id=>[id,this.logic.level(id)])),stun:this.logic.stun,teamOf:this.logic.teamOf})}
protected status(id:string){return (this.logic.level(id)===0?'上層優先接果':'下層接漏果')+'｜'+(this.now<this.logic.stun[id]?'暈眩':'避開刺球')}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'上層漏接的果實會落到下層｜每10秒交換',27)}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"248-canopy-fruit",thumbnail:"🍎",instructions:["左右移動接水果，避開刺球。","上層漏接的水果落到下層。","每10秒交換層位，隊伍平均得分高者勝。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
