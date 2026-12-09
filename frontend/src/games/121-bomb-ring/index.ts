import * as THREE from 'three'
import {defineGame,draw,teams,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {RingLogic} from './logic'
class Game extends ExpansionRound{
 private logic!:RingLogic
 private teamOf!:Record<string,string>
 private positions=new Map<string,THREE.Vector3>()
 private bombs:THREE.Group[]=[]
 constructor(ctx:GameContext){super(ctx,'團隊炸彈攻防','把炸彈傳給下一位空手玩家｜團隊生存')}
 protected setup(){const ts=teams.makeTeams(this.ctx.players.map(p=>p.id),2,this.ctx.random);this.teamOf=teams.teamMap(ts);const ids:string[]=[];for(let i=0;i<Math.max(...ts.map(t=>t.members.length));i++)for(const t of ts)if(t.members[i])ids.push(t.members[i]);this.logic=new RingLogic(ids,this.teamOf,this.ctx.random,this.ctx.duration,this.ctx.options?.rounds)
  cylinder(this.field,10,.5,0x475569,0,-.3,0);const ring=mesh(this.field,new THREE.TorusGeometry(8.9,.17,8,64),mat(0xfbbf24),0,.04,0);ring.rotation.x=Math.PI/2
  ids.forEach((id,i)=>{const a=i*2*Math.PI/ids.length,x=6.4*Math.cos(a),z=6.4*Math.sin(a);this.positions.set(id,new THREE.Vector3(x,0,z));const c=this.character(id,this.field,x,0,z);c.setFacing(Math.atan2(x,z));cylinder(this.field,.95,.12,this.teamOf[id]==='red'?0xf43f5e:0x38bdf8,x,.04,z)})
  for(let j=0;j<6;j++){const g=new THREE.Group();ball(g,.42,0x202936);cylinder(g,.11,.24,0x9ca3af,0,.46,0);ball(g,.12,0xff9234,0,.65,0);g.visible=false;this.field.add(g);this.bombs.push(g)}
  for(let k=0;k<12;k++){const a=k*Math.PI/6;box(this.field,.4,.12,.4,0xfbbf24,9.3*Math.cos(a),.05,9.3*Math.sin(a));const mark=box(this.field,.85,.025,.15,k%2?0x60a5fa:0xfb7185,8.35*Math.cos(a),.015,8.35*Math.sin(a));mark.rotation.y=-a}
  this.camPos.set(0,19,26);this.camLook.set(0,.5,0)}
 private sync(){for(const p of this.ctx.players){const alive=this.logic.alive.has(p.id),held=this.logic.bombs.some(b=>b.holder===p.id),next=this.logic.next(p.id),free=!this.logic.bombs.some(b=>b.holder===next);this.prompt(p.id,!alive?'已淘汰':this.logic.phase!=='playing'?'準備下一輪':held?(free?'快傳！':'下一位還有炸彈'):'等待炸彈',this.teamOf[p.id]==='red'?'紅隊':'藍隊',!alive||!held||!free||this.logic.phase!=='playing')}}
 protected begin(){this.logic.begin(0);this.sync()}
 protected play(i:PlayerInput){if(i.inputType==='press'&&this.logic.pass(i.playerId,this.now)){this.ctx.audio.whoosh();this.chars.get(i.playerId)?.setAnimation('swing');this.sync()}}
 protected simulate(_dt:number,now:number){const before=this.logic.phase;if(this.logic.step(now)){if(before==='playing'&&this.logic.phase==='between'){this.ctx.audio.fail();for(const b of this.logic.bombs){const pos=this.positions.get(b.holder)!;this.spark(b.holder,pos.x,1.6,pos.z,0xff823a,16);this.particles.spawnDust(pos.x,.4,pos.z,5)}}else this.ctx.audio.tick();this.sync()}}
 protected renderGame(dt:number,now:number){this.bombs.forEach((g,i)=>{const b=this.logic.bombs[i];g.visible=!!b&&this.logic.phase==='playing';if(b&&g.visible){const from=this.positions.get(b.from)!,to=this.positions.get(b.holder)!,u=Math.min(1,Math.max(0,(now-b.passAt)/.23));g.position.copy(from).lerp(to,u);g.position.y=1.9+Math.sin(Math.PI*u)*1.2;g.position.x*=.85;g.position.z*=.85;g.scale.setScalar(1+.1*Math.sin(now*18))}})
  this.chars.forEach((c,id)=>{const pos=this.positions.get(id)!,alive=this.logic.alive.has(id);const target=pos.clone().multiplyScalar(alive?1:1.35);c.root.position.lerp(target,Math.min(1,dt*5));c.setAnimation(!alive?'lose':this.logic.bombs.some(b=>b.holder===id)&&this.logic.phase==='playing'?'attack':'idle')})}
 protected scores(){return this.logic.scores()}
 protected teams(){return this.teamOf}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>[p.id,(this.teamOf[p.id]==='red'?'紅隊':'藍隊')+' · '+(this.logic.alive.has(p.id)?'存活':'出局')]))}
 protected isOver(){return this.logic.phase==='over'||super.isOver()}
 protected disconnect(id:string){this.logic.connected.delete(id)}
 protected reconnect(id:string){this.logic.connected.add(id);this.sync()}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'第 '+this.logic.round+' 輪 · '+(this.logic.phase==='between'?'爆破！':Math.max(0,this.logic.deadline-this.now).toFixed(1)+' 秒'),960,126,32,'#fef08a');const s=this.logic.teamScores();draw.text(g,'紅隊 '+Math.round((s.red??0)*100)+'% ｜ 藍隊 '+Math.round((s.blue??0)*100)+'%',960,170,26)}
}
export default defineGame({gameId:'121-bomb-ring',thumbnail:'💣',instructions:['紅藍兩隊交錯圍圈，拿到炸彈時按傳遞鍵。','下一位必須空手才能傳；時間到，仍拿炸彈的人出局。','炸彈逐輪減少。最後存活隊勝；時間到比各隊存活比例。'],controller:{type:'single-button',label:'傳出去！'},scoring:{unit:'團隊存活分'},create:ctx=>new Game(ctx)})
