import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic,DASH_SECONDS} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"蓄衝碰碰球團戰","移動球形載具，碰撞推落對手。")}
private mounts=new Map<string,{root:THREE.Group;sphere:THREE.Mesh;trail:THREE.Mesh}>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.dashCooldownMs ?? 1150) / 1000);cylinder(this.field,5.25,.55,0x8297aa,0,-.28,0);cylinder(this.field,5.05,.06,0xb4c8d2,0,.02,0);for(let i=0;i<32;i++){const a=i*Math.PI/16;box(this.field,.1,.05,.35,0xe6bd79,Math.sin(a)*5.08,.07,Math.cos(a)*5.08).rotation.y=a}for(const id of this.logic.ids){const g=new THREE.Group();this.field.add(g);const m=ball(g,.5,this.logic.teamOf[id]===0?0xe98e80:0x7fbbdc,0,.54,0);const ring=mesh(g,new THREE.TorusGeometry(.75,.055,8,28),mat(0xf6ce79),0,.65,0);ring.rotation.x=Math.PI/2;this.character(id,g,0,.98,0).root.scale.setScalar(.7);this.mounts.set(id,{root:g,sphere:m,trail:ring})}this.camPos.set(0,18,23);this.camLook.set(0,.4,0)}
protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id],m=this.mounts.get(id)!;m.root.position.set(p.x,p.out?-Math.min(5,(now-p.hit)*4):.05,p.z);m.root.visible=!p.out||now-p.hit<1;m.sphere.rotation.set(now*p.vz*.5,0,-now*p.vx*.5);const charging=now-this.logic.charge[id]<DASH_SECONDS;if(this.started&&charging&&!m.trail.visible)this.particles.spawnDust(p.x,.1,p.z,5);m.trail.visible=charging;this.faceMove(this.chars.get(id)!,p.vx,p.vz);this.chars.get(id)!.setAnimation(m.trail.visible?'attack':'idle')}this.snapshot(now,{charge:this.logic.charge,teamOf:this.logic.teamOf})}
protected status(id:string){return this.logic.players[id].out?'已淘汰':'移動有慣性｜按衝撞可強推，但可能滑出'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'紅 '+this.logic.members[0].filter(id=>!this.logic.players[id].out).length+' 人｜藍 '+this.logic.members[1].filter(id=>!this.logic.players[id].out).length+' 人｜衝撞有風險',27)}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"278-charge-ball-teams",thumbnail:"🔵",instructions:["移動球形載具，碰撞推落對手。","按鍵衝刺，注意慣性及墜落。","最後存活隊伍勝。"],controller:{"type":"joystick","actionButton":"衝撞"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
