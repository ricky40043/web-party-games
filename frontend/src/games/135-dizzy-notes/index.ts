import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,mesh,mat,cylinder} from '@/sdk/expansion-round'
import {DizzyLogic} from './logic'
class Game extends ExpansionRound{
 private logic!:DizzyLogic;private disc=new THREE.Group();private notes:THREE.Group[]=[];private arrows=new Map<string,THREE.Group>()
 constructor(ctx:GameContext){super(ctx,'暈眩音符大亂鬥','方向不斷偏轉｜跳起搶音符')}
 protected setup(){this.logic=new DizzyLogic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration, (this.ctx.options?.jumpMs ?? 680) / 1000);const r=this.logic.radius;this.field.add(this.disc)
 mesh(this.disc,new THREE.CylinderGeometry(r,r,.4,64),mat(0x161b31),0,-.2,0)
 for(let i=1;i<=7;i++){const ring=mesh(this.disc,new THREE.TorusGeometry(r*i/8,.035,5,64),mat(i%2?0x545f91:0x363f63),0,.02,0);ring.rotation.x=Math.PI/2}
 cylinder(this.disc,1.55,.07,0xec4899,0,.035,0);box(this.disc,.22,.08,r-1.2,0x22d3ee,0,.045,r/2)
 for(const p of this.ctx.players){const s=this.logic.players[p.id];this.character(p.id,this.field,s.x,0,s.y);const arrow=new THREE.Group();this.field.add(arrow);box(arrow,.1,.045,.65,p.hex,0,0,.22);const head=mesh(arrow,new THREE.ConeGeometry(.23,.35,3),mat(p.hex),0,0,.68);head.rotation.x=Math.PI/2;this.arrows.set(p.id,arrow)}
 for(let i=0;i<this.logic.notes.length;i++){const n=new THREE.Group();this.field.add(n);ball(n,.32,0xfacc15,-.15,0,0);box(n,.12,.7,.12,0xfacc15,.1,.32,0);box(n,.34,.14,.13,0xfacc15,.25,.62,0);this.notes.push(n)}
 this.camPos.set(0,r*2.5+3,r*2.4+3);this.camLook.set(0,.5,0)}
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.set(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y));if(i.inputType==='press'&&this.logic.action(i.playerId,this.now))this.ctx.audio.whoosh()}
 protected simulate(dt:number,now:number){const e=this.logic.step(dt,now);for(const id of e.collected){const p=this.logic.players[id];this.spark(id,p.x,1.5,p.y,0xfacc15,8);this.ctx.audio.success();this.prompt(id,'搶更多音符！',p.score+' 分')}if(e.stuns.length)this.ctx.audio.hit()}
 protected renderGame(_dt:number,now:number){this.disc.rotation.y=now*.8;this.notes.forEach((n,i)=>{const p=this.logic.notes[i];n.position.set(p.x,1.55+Math.sin(now*4+i)*.15,p.y);n.rotation.y=now*2})
 for(const p of this.ctx.players){const s=this.logic.players[p.id],c=this.chars.get(p.id)!;c.root.position.set(s.x,this.logic.height(s,now),s.y);if(Math.hypot(s.vx,s.vy)>.1)c.setFacing(Math.atan2(s.vx,s.vy));c.setAnimation(now<s.stun?'hit':s.jumpAt!==null?'jump':Math.hypot(s.vx,s.vy)>.2?'run':'idle');const ar=this.arrows.get(p.id)!;ar.position.set(s.x,.08,s.y);ar.rotation.y=Math.PI-this.logic.angle(now)}
 this.engine.canvas.dataset.previewDizzy=JSON.stringify({angle:this.logic.angle(now),notes:this.logic.notes,players:this.ctx.players.map(p=>this.logic.players[p.id])})}
 protected scores(){return this.logic.scores()}
 protected disconnect(id:string){this.logic.clear(id)}
 protected reconnect(id:string){this.prompt(id,'跳起搶音符！',this.logic.players[id].score+' 分')}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'方向箭頭 = 搖桿向上的實際方向',960,126,29,'#fef08a')}
}
export default defineGame({gameId:'135-dizzy-notes',thumbnail:'🎵',instructions:['唱盤旋轉使搖桿方向持續偏移，觀察腳下方向箭頭。','移動到音符下方，按跳躍取得音符；空中再次按可重踏附近對手。','30秒取得最多音符者勝。'],controller:{type:'joystick',actionButton:'跳／重踏'},scoring:{unit:'音符'},create:ctx=>new Game(ctx)})
