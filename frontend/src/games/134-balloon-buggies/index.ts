import { survivalLabel } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,mesh,mat,cylinder} from '@/sdk/expansion-round'
import {BuggyLogic,FRONT,REAR} from './logic'
class Game extends ExpansionRound{
 private logic!:BuggyLogic
 private rigs=new Map<string,{root:THREE.Group;balloon:THREE.Mesh}>()
 private finishAt:number|null=null
 constructor(ctx:GameContext){super(ctx,'氣球碰碰車','上下前進後退｜左右轉向｜刺破車尾氣球')}
 protected setup(){this.logic=new BuggyLogic(this.ctx.players.map(p=>p.id),this.ctx.duration,(this.ctx.options?.collisionMs ?? 350) / 1000);const r=this.logic.radius
 mesh(this.field,new THREE.CylinderGeometry(r,r,.55,64),mat(0x334155),0,-.28,0)
 const ring=mesh(this.field,new THREE.TorusGeometry(r,.13,8,64),mat(0xfbbf24),0,.8,0);ring.rotation.x=Math.PI/2
 for(let i=0;i<40;i++){const a=i*Math.PI/20;cylinder(this.field,.07,1.3,0x94a3b8,Math.cos(a)*r,.65,Math.sin(a)*r)}
 for(const p of this.ctx.players){const s=this.logic.cars[p.id],root=new THREE.Group();this.field.add(root);root.position.set(s.x,0,s.y)
 box(root,1.22,.42,1.65,p.hex,0,.48,0);box(root,.84,.35,.8,0x1e293b,0,.85,-.12)
 for(const x of [-.65,.65])for(const z of [-.55,.55]){const w=cylinder(root,.32,.23,0x17212f,x,.32,z);w.rotation.z=Math.PI/2}
 const spike=mesh(root,new THREE.ConeGeometry(.26,.55,7),mat(0xe2e8f0),0,.62,FRONT-.13);spike.rotation.x=Math.PI/2
 cylinder(root,.045,1.25,0xffffff,0,.72,-REAR);const b=ball(root,.62,p.hex,0,.72,-REAR);b.scale.set(1,1.25,1)
 const c=this.character(p.id,root,0,.72,-.04);c.root.scale.setScalar(.56);c.setFacing(0);this.rigs.set(p.id,{root,balloon:b})}
 this.camPos.set(0,r*2.6+3,r*2.5+4);this.camLook.set(0,.5,0)}
 protected play(i:PlayerInput){if(i.inputType==='axis'&&this.finishAt===null)this.logic.set(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y))}
 protected simulate(dt:number,now:number){if(this.finishAt!==null)return;const e=this.logic.step(dt,now);for(const id of e.popped){const p=this.logic.cars[id];this.spark(id,p.x,1,p.y,0xffdd66,18);this.ctx.audio.fail();this.prompt(id,'氣球爆破！已淘汰',undefined,true)}if(e.bumps.length)this.ctx.audio.hit();if(this.logic.over(now)){this.finishAt=now;this.ctx.sendToPlayers({prompt:'比賽結束',locked:true})}}
 protected renderGame(_dt:number,now:number){for(const [id,r] of this.rigs){const p=this.logic.cars[id];r.root.position.set(p.x,0,p.y);r.root.rotation.y=p.angle;r.balloon.visible=p.outAt===null;r.root.visible=p.outAt===null||now-p.outAt<1.1;const c=this.chars.get(id)!;c.setAnimation(p.outAt!==null?'lose':now<p.stun?'hit':'idle')}this.engine.canvas.dataset.previewBuggies=JSON.stringify(this.ctx.players.map(p=>this.logic.cars[p.id]))}
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>[p.id,survivalLabel(this.logic.cars[p.id].outAt)]))}
 protected isOver(){return this.finishAt!==null&&this.now-this.finishAt>=1.15}
 protected disconnect(id:string){this.logic.clear(id)}
 protected reconnect(id:string){this.prompt(id,'上下前進後退｜左右轉向',undefined,this.logic.cars[id].outAt!==null||this.finishAt!==null)}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'剩餘 '+this.logic.alive.length+' 人',30)}
}
export default defineGame({gameId:'134-balloon-buggies',thumbnail:'🎈',instructions:['上下控制前進與後退，左右讓車身旋轉。','用車頭尖端刺破對手後方的氣球；撞牆或撞車會短暫暈眩。','氣球爆破即淘汰，30秒內最後存活者獲勝；存活多人平手。'],controller:{type:'joystick'},scoring:{unit:'生存分'},create:ctx=>new Game(ctx)})
