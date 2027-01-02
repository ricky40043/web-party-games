import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {SneakLogic,SWITCH} from './logic'
class Game extends ExpansionRound{
 private logic!:SneakLogic;private rigs=new Map<string,{root:THREE.Group;barrel:THREE.Group;door:THREE.Mesh;button:THREE.Mesh}>();private guard=new THREE.Group();private eyes:THREE.Mesh[]=[];private finishAt:number|null=null
 constructor(ctx:GameContext){super(ctx,'偷偷逃出警衛室','趁睡著移動｜警衛醒前藏好')}
 protected setup(){this.logic=new SneakLogic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration, (this.ctx.options?.hideMs ?? 420) / 1000);const n=this.ctx.players.length,w=n*2.55
 box(this.field,w+2,.45,25,0x475569,0,-.25,-9);box(this.field,w+2,4,.6,0x263449,0,2,-22)
 for(const [i,p] of this.ctx.players.entries()){const x=(i-(n-1)/2)*2.55;box(this.field,2.35,.06,21,0x64748b,x,.025,-10);box(this.field,.045,.08,21,0xd6d3d1,x+1.19,.07,-10)
 const root=new THREE.Group();root.position.x=x;this.field.add(root);const c=this.character(p.id,root);c.root.scale.setScalar(.75)
 const barrel=new THREE.Group();root.add(barrel);mesh(barrel,new THREE.CylinderGeometry(.72,.8,1.45,12,1,true),mat(p.hex),0,.72,0);for(const y of [.22,1.15]){const band=mesh(barrel,new THREE.TorusGeometry(.76,.07,8,16),mat(0x334155),0,y,0);band.rotation.x=Math.PI/2}cylinder(barrel,.74,.13,p.hex,0,1.48,0)
 const door=box(this.field,1.95,2.1,.28,0x78350f,x,1.05,1.1),button=box(this.field,.85,.35,.85,0xef4444,x,.23,-SWITCH);this.rigs.set(p.id,{root,barrel,door,button})}
 this.guard.position.set(0,2.6,-21);this.field.add(this.guard);ball(this.guard,2.05,0x344766);const snout=ball(this.guard,.8,0xf5bf8a,0,-.42,1.7);snout.scale.set(1.4,.65,.55);for(const x of [-.68,.68]){const e=ball(this.guard,.32,0xfff7ed,x,.38,1.75);this.eyes.push(e);ball(this.guard,.12,0x17212f,x,.38,2.03);ball(this.guard,.5,0x233149,x*2,1.6,.1)}
 this.camPos.set(0,Math.max(29,w*1.1),29);this.camLook.set(0,.5,-10)}
 protected play(i:PlayerInput){if(i.inputType==='axis'&&this.finishAt===null)this.logic.set(i.playerId,Number(i.inputData?.y),this.now)}
 protected simulate(dt:number,now:number){if(this.finishAt!==null)return;const prev=this.logic.phase,e=this.logic.step(dt,now);if(prev!==this.logic.phase)this.ctx.audio.tick();for(const id of e.opened){this.ctx.audio.success();this.prompt(id,'開關已啟動！向下折返')}for(const id of e.caught){this.ctx.audio.fail();this.prompt(id,'被警衛發現！',undefined,true)}for(const id of e.escaped){this.ctx.audio.success();this.prompt(id,'成功逃出！',undefined,true)}if(this.logic.over(now)){this.finishAt=now;this.ctx.sendToPlayers({locked:true,prompt:'比賽結束'})}}
 protected renderGame(dt:number,now:number){this.guard.scale.y=1+.055*Math.sin(now*4);this.eyes.forEach(e=>e.scale.y=this.logic.phase==='awake'?1:this.logic.phase==='warning'?.38:.08)
 for(const [id,r] of this.rigs){const p=this.logic.players[id],c=this.chars.get(id)!,hidden=this.logic.hidden(p,now),target=p.escapedAt!==null?2:-p.pos;r.root.position.z=THREE.MathUtils.lerp(r.root.position.z,target,Math.min(1,dt*13));r.root.visible=p.outAt===null||now-p.outAt<1.1;r.root.position.y=p.outAt===null?0:Math.max(0,(now-p.outAt)*2.8);r.barrel.position.y=hidden?0:-.46;c.root.visible=!hidden||p.outAt!==null||p.escapedAt!==null;c.stepUp(p.outAt===null&&p.escapedAt===null?.97:0);c.setFacing(p.opened?0:Math.PI);c.setAnimation(p.outAt!==null?'lose':p.escapedAt!==null?'victory':Math.abs(p.velocity)>.2?'run':'idle');r.door.position.y=p.opened?3.25:1.05;(r.button.material as THREE.MeshStandardMaterial).color.setHex(p.opened?0x22c55e:0xef4444)}
 this.engine.canvas.dataset.previewSneak=JSON.stringify({phase:this.logic.phase,players:this.ctx.players.map(p=>this.logic.players[p.id])})}
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>{const s=this.logic.players[p.id];return [p.id,s.escapedAt!==null?s.escapedAt.toFixed(2)+' 秒逃出':s.outAt!==null?'被發現':'未逃出']}))}
 protected isOver(){return this.finishAt!==null&&this.now-this.finishAt>=1.2}
 protected disconnect(id:string){this.logic.clear(id,this.now)}
 protected reconnect(id:string){const p=this.logic.players[id];this.prompt(id,p.opened?'向下折返':'向上前往開關',undefined,p.outAt!==null||p.escapedAt!==null||this.finishAt!==null)}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,this.logic.phase==='sleep'?'警衛睡著了':this.logic.phase==='warning'?'警衛快醒了！放手！':'警衛醒來！',34,'',this.logic.phase==='sleep'?'#86efac':'#fbbf24')}
}
export default defineGame({gameId:'136-sleepy-guard',thumbnail:'🛢️',instructions:['向上推搖桿前往開關，觸碰開關後向下折返出口。','警衛快醒時立刻放開搖桿，減速並躲進桶內需要短暫時間。','警衛醒來時仍在外面即淘汰；先逃出者排名較高，60秒結束。'],controller:{type:'joystick'},scoring:{unit:'逃生分'},create:ctx=>new Game(ctx)})
