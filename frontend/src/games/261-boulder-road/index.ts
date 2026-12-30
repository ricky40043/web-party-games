import { createTree } from '@/sdk/three/stage'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"碎石開路接力","移動到巨石前並面向巨石，按打石。")}
private cars:THREE.Group[]=[];private rocks:THREE.Mesh[][]=[[],[]];private roots:THREE.Group[]=[];private stripes:THREE.Mesh[][]=[[],[]]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.segments);for(let s=0;s<2;s++){const root=new THREE.Group();root.position.x=s===0?-5:5;this.field.add(root);this.roots.push(root);box(root,9.2,.3,13,0x8aa99a,0,-.15,0);box(root,7.6,.08,12,0x687c8b,0,.02,0);for(let j=0;j<7;j++)this.stripes[s].push(box(root,.13,.025,.8,0xe6d9a5,0,.07,j*1.7-5.1));for(const x of [-4.2,4.2])for(let z=-5;z<=5;z+=2.5){root.add(createTree(x,z,.46))}const car=new THREE.Group();root.add(car);box(car,1.65,.55,2.25,s===0?0xdf9480:0x81b7d7,0,.53,0);box(car,1.25,.55,1.1,0xc1dae2,0,1,-.26);for(const x of [-.85,.85])for(const z of [-.7,.7])cylinder(car,.31,.19,0x3f5064,x,.32,z).rotation.z=Math.PI/2;this.cars.push(car);for(let i=0;i<3;i++)this.rocks[s].push(mesh(root,new THREE.DodecahedronGeometry(1),mat(0x9e9c99)));for(const id of this.logic.members[s])this.character(id,root).root.scale.setScalar(.76)}this.camPos.set(0,24,28);this.camLook.set(0,.4,0)}
protected renderGame(_dt:number,now:number){for(let s=0;s<2;s++){const q=this.logic.rocks[s];this.rocks[s].forEach((m,i)=>{const r=q[i];const visible=!!r&&r.hp>0;if(this.started&&m.visible&&!visible){const v=m.getWorldPosition(new THREE.Vector3());this.particles.spawnDust(v.x,v.y,v.z,6);this.particles.spawnSparks(v.x,v.y,v.z,0xe9cba1,5)}m.visible=visible;if(r){const v=(.67+.035*r.max)*(.55+.45*r.hp/r.max);m.position.set(r.x,v*.72,r.z);m.scale.setScalar(v);m.rotation.y=(r.max-r.hp)*.15}});const f=this.logic.advance[s]?1-Math.max(0,(this.logic.advance[s]-now)/.6):0;this.cars[s].position.set(0,.05,5-f*5);this.stripes[s].forEach((m,i)=>m.position.z=((i*1.7+f*4)%11.9)-5.9);this.roots[s].rotation.y=0;for(const id of this.logic.members[s]){const p=this.logic.players[id];this.actor(id,p.x,.07,p.z,now);if(now<this.logic.stun[id])this.chars.get(id)!.setAnimation('hit')}}this.snapshot(now,{rocks:this.logic.rocks,sections:this.logic.sections,teamOf:this.logic.teamOf,stun:this.logic.stun})}
protected status(id:string){return this.now<this.logic.stun[id]?'被隊友誤擊！':'第 '+Math.min(5,this.logic.sections[this.logic.teamOf[id]]+1)+' 段｜靠近巨石面向打石'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'紅隊 '+this.logic.sections[0]+'/'+this.logic.segments+' 段｜藍隊 '+this.logic.sections[1]+'/'+this.logic.segments+' 段')}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"261-boulder-road",thumbnail:"🪨",instructions:["移動到巨石前並面向巨石，按打石。","清掉一組石頭，等待隊友恢復後車輛前進。","誤擊隊友會暈眩，先完成指定路段勝。"],controller:{"type":"joystick","actionButton":"打石"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
