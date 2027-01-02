import { survivalLabel } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,ball,box,mesh,mat,cylinder} from '@/sdk/expansion-round'
import {IslandLogic} from './logic'
class Game extends ExpansionRound{
 private logic!:IslandLogic;private island=new THREE.Group();private shells:{root:THREE.Group;shadow:THREE.Mesh;ball:THREE.Mesh}[]=[];private finishAt:number|null=null
 constructor(ctx:GameContext){super(ctx,'浮島砲彈求生','躲開落點｜跳起避震｜別滑落海中')}
 protected setup(){this.logic=new IslandLogic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.ballIntervalPercent);const r=this.logic.radius
 box(this.field,2*r+12,.22,2*r+12,0x167ba7,0,-2.1,0).userData.cameraDecor=true;
 for(let j=0;j<24;j++){const a=j*Math.PI/12,rad=r+1.5+(j%3)*1.35;const wave=box(this.field,1.05+(j%3)*.3,.026,.10,0x78c6dc,Math.cos(a)*rad,-1.97,Math.sin(a)*rad);wave.rotation.y=a*.3;wave.userData.cameraDecor=true}
 this.field.add(this.island);mesh(this.island,new THREE.CylinderGeometry(r,r*.83,1.1,64),mat(0x936447),0,-.55,0);mesh(this.island,new THREE.CylinderGeometry(r,r,.17,64),mat(0x65b96d),0,-.085,0)
 for(let k=0;k<24;k++){const a=k*Math.PI/12;const stone=ball(this.island,.22,0xe8d7aa,Math.cos(a)*(r-.28),.04,Math.sin(a)*(r-.28));stone.scale.y=.25}
 for(const x of [-11,11]){box(this.field,4,.85,2.6,0x795337,x,-1.1,-12);cylinder(this.field,.12,3.5,0x795337,x,.8,-12);box(this.field,2.3,1.8,.1,0xf4e0b8,x,1.4,-12)}
 for(const p of this.ctx.players){const s=this.logic.players[p.id];this.character(p.id,this.island,s.x,0,s.y)}
 for(let k=0;k<5;k++){const g=new THREE.Group();this.island.add(g);const shadow=mesh(g,new THREE.RingGeometry(.72,1.02,32),mat(0xff5e4d));shadow.rotation.x=-Math.PI/2;shadow.position.y=.035;const b=ball(g,.58,0x222b3e);ball(b,.15,0xf59e0b,0,.52,0);g.visible=false;this.shells.push({root:g,shadow,ball:b})}
 this.camPos.set(0,r*2.65+2,r*2.35+6);this.camLook.set(0,0,0)}
 protected play(i:PlayerInput){if(this.finishAt!==null)return;if(i.inputType==='axis')this.logic.set(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y));if(i.inputType==='press'&&this.logic.jump(i.playerId,this.now))this.ctx.audio.whoosh()}
 protected simulate(dt:number,now:number){if(this.finishAt!==null)return;const e=this.logic.step(dt,now);for(const s of e.impacts){this.spark('shell'+s.id,s.x,.4,s.y,0xffb44d,24);this.ctx.audio.hit()}for(const id of [...e.hits,...e.falls]){this.ctx.audio.fail();this.prompt(id,'已淘汰',undefined,true)}if(this.logic.over(now)){this.finishAt=now;this.ctx.sendToPlayers({locked:true,prompt:'比賽結束'})}}
 protected renderGame(dt:number,now:number){this.island.rotation.x=THREE.MathUtils.lerp(this.island.rotation.x,this.logic.tiltY*.15,Math.min(1,dt*10));this.island.rotation.z=THREE.MathUtils.lerp(this.island.rotation.z,-this.logic.tiltX*.15,Math.min(1,dt*10))
 this.shells.forEach((r,i)=>{const s=this.logic.shells[i];r.root.visible=!!s;if(s){r.root.position.set(s.x,0,s.y);r.ball.position.y=Math.max(.58,(s.at-now)*10);r.shadow.scale.setScalar(.8+.2*Math.sin(now*14))}})
 for(const [id,c] of this.chars){const p=this.logic.players[id],age=p.outAt===null?0:now-p.outAt;c.root.visible=p.outAt===null||age<1.05;c.root.position.set(p.x,p.outAt===null?this.logic.height(p,now):-age*age*4,p.y);if(Math.hypot(p.vx,p.vy)>.1)c.setFacing(Math.atan2(p.vx,p.vy));c.setAnimation(p.outAt!==null?'fall':now<p.stunUntil?'hit':p.jumpAt!==null?'jump':Math.hypot(p.vx,p.vy)>.25?'run':'idle')}
 this.engine.canvas.dataset.previewIsland=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),shells:this.logic.shells,now})}
 protected details() {
  return Object.fromEntries(Object.entries(this.logic.players).map(([id, p]) => [id, survivalLabel(p.outAt)]))
 }
 protected scores(){return this.logic.scores()}
 protected isOver(){return this.finishAt!==null&&this.now-this.finishAt>=1.1}
 protected disconnect(id:string){this.logic.clear(id)}
 protected reconnect(id:string){this.prompt(id,'躲砲彈！',undefined,this.logic.players[id].outAt!==null||this.finishAt!==null)}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'剩餘 '+this.logic.alive.length+' 人',30)}
}
export default defineGame({gameId:'140-tilting-island',thumbnail:'💣',instructions:['紅圈預告砲彈落點，移動避開直接命中。','砲彈撞島會震暈地面角色並造成傾斜，適時跳起避震。','落水或直接受擊淘汰，30秒最後存活者勝。'],controller:{type:'joystick',actionButton:'跳躍'},scoring:{unit:'生存分'},create:ctx=>new Game(ctx)})
