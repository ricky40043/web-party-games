import { raceLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {ManorLogic} from './logic'
const Y=(floor:number)=>(3-floor)*3.25
const X=(door:number)=>(door-2.5)*3.15
class Game extends ExpansionRound{
 private logic!:ManorLogic;private doors:THREE.Group[][]=[];private finishAt:number|null=null
 constructor(ctx:GameContext){super(ctx,'鬼屋迷門逃生','每層只有一扇門通往下一樓')}
 protected setup(){this.logic=new ManorLogic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.floors);for(let f=0;f<this.logic.floors;f++){const y=Y(f);box(this.field,20.5,.22,3.9,0x4b3c55,0,y-.12,0);box(this.field,20.5,3,.22,0x353448,0,y+1.45,-1.92);const row:THREE.Group[]=[];for(let d=0;d<6;d++){const g=new THREE.Group();this.field.add(g);g.position.set(X(d),y,-1.72);box(g,2.15,2.62,.17,0x9d785d,0,1.31,0);box(g,1.7,2.24,.22,0x42324d,0,1.17,.15);ball(g,.105,0xfbbf24,.63,1.1,.34);const top=mesh(g,new THREE.ConeGeometry(.45,.45,4),mat(0x85869f),0,2.77,.13);top.rotation.y=Math.PI/4;row.push(g)}this.doors.push(row)}
 for(const x of [-10.2,10.2]){cylinder(this.field,.17,13.2,0x5e536b,x,6.5,1.9);for(let f=0;f<this.logic.floors;f++)ball(this.field,.28,0xf9db85,x,Y(f)+2.3,1.5)}
 box(this.field,20.5,.35,6,0x5b6572,0,-3.3,0);for(const p of this.ctx.players){const s=this.logic.players[p.id];this.character(p.id,this.field,X(s.door),Y(s.floor),1.3)}
 this.camPos.set(0,13,34);this.camLook.set(0,5.5,0)}
 protected play(i:PlayerInput){if(this.finishAt!==null)return;const id=i.playerId;if(i.inputType==='axis')this.logic.move(id,Number(i.inputData?.x),this.now);if(i.inputType==='press'){const v=this.logic.enter(id,this.now);if(v){this.ctx.audio[v==='down'?'success':'fail']();this.prompt(id,v==='down'?'找到正確門！':'傳送回同樓')}}}
 protected simulate(_dt:number,now:number){if(this.finishAt===null&&this.logic.over(now)){this.finishAt=now;this.ctx.sendToPlayers({locked:true,prompt:'比賽結束'})}}
 protected renderGame(dt:number,now:number){for(const [id,c] of this.chars){const p=this.logic.players[id],i=this.ctx.players.findIndex(v=>v.id===id),x=X(p.door)+(i%3-1)*.48,z=.9+(i%2)*.6;this.faceMove(c,x-c.root.position.x,z-c.root.position.z,0);c.root.position.lerp(new THREE.Vector3(x,Y(p.floor),z),Math.min(1,dt*13));c.root.scale.setScalar(.66);c.setAnimation(p.finishAt!==null?'victory':now<p.flashUntil?'jump':'idle');if(now<p.flashUntil&&p.floor<this.logic.floors){const d=this.doors[p.floor][p.door];d.rotation.y=Math.sin(now*12)*.12}else if(p.floor<this.logic.floors)this.doors[p.floor][p.door].rotation.y=0}
 this.engine.canvas.dataset.previewManor=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),now})}
 protected details() {
  return raceLabels(this.logic.players, p => `通過 ${p.floor}/${this.logic.floors} 層`)
 }
 protected scores(){return this.logic.scores()}
 protected isOver(){return this.finishAt!==null&&this.now-this.finishAt>=.8}
 protected reconnect(id:string){this.prompt(id,'選門並進入',undefined,this.finishAt!==null)}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'最先逃出鬼屋者勝',29)}
}
export default defineGame({gameId:'148-door-manor',thumbnail:'🚪',instructions:({floors})=>['左右搖桿選擇門，按鍵進入。','六扇門只有一扇通下一樓；錯門會傳送回同樓另一位置。','通過'+(floors?' '+floors+' 層':'全部樓層')+'即可逃出，45秒無人逃出則平手。'],controller:{type:'joystick',actionButton:'進門'},scoring:{unit:'逃生分'},create:ctx=>new Game(ctx)})
