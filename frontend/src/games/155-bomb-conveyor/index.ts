import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {makeTeams} from '@/sdk/teams'
import {ConveyorLogic} from './logic'
const Z=(lane:number)=>(lane-2.5)*2.15
class Game extends ExpansionRound{
 private logic!:ConveyorLogic;private bombRigs:THREE.Group[]=[];private lamps:THREE.Mesh[][]=[];private finishAt:number|null=null;private flash=new Map<string,number>()
 constructor(ctx:GameContext){super(ctx,'炸彈輸送帶攻防','移到亮燈軌道｜按下反轉炸彈')}
 protected setup(){const teams=makeTeams(this.ctx.players.map(p=>p.id),2,this.ctx.random);this.logic=new ConveyorLogic(teams,this.ctx.duration,(this.ctx.options?.stunMs ?? 1150) / 1000);box(this.field,20,.45,14,0x49566e,0,-.25,0);for(const [i,t] of teams.entries()){const side=i===0?-1:1;box(this.field,3.5,.16,13.6,t.color,side*8.1,.04,0);for(const id of t.members){const c=this.character(id,this.field,side*8,0,Z(this.logic.players[id].lane));c.root.scale.setScalar(.75);c.setFacing(-side*Math.PI/2)}}
 for(let i=0;i<6;i++){const z=Z(i);box(this.field,12,.48,1.72,0x334155,0,.25,z);for(let j=0;j<22;j++)box(this.field,.13,.07,1.57,0x758399,(j-10.5)*.53,.52,z);const lamps:THREE.Mesh[]=[];for(const side of [-1,1]){box(this.field,1.15,.44,1.45,side<0?teams[0].color:teams[1].color,side*6.62,.28,z);lamps.push(cylinder(this.field,.34,.14,0x334155,side*6.62,.58,z))}this.lamps.push(lamps)
 const g=new THREE.Group();this.field.add(g);ball(g,.52,0x182539,0,.56,0);cylinder(g,.07,.27,0x9b663a,0,1.15,0);ball(g,.12,0xfbbf24,0,1.32,0);const arrow=mesh(g,new THREE.ConeGeometry(.20,.45,3),mat(0xf8d765),0,.13,.75);arrow.rotation.x=Math.PI/2;this.bombRigs.push(g)}
 this.camPos.set(0,26,27);this.camLook.set(0,.2,0)}
 protected play(i:PlayerInput){if(this.finishAt!==null)return;if(i.inputType==='axis')this.logic.move(i.playerId,Number(i.inputData?.y),this.now);if(i.inputType==='press'&&this.logic.press(i.playerId,this.now)){this.ctx.audio.success();this.flash.set(i.playerId,this.now);this.prompt(i.playerId,'反轉成功！')}}
 protected simulate(dt:number,now:number){if(this.finishAt!==null)return;for(const e of this.logic.step(dt,now)){const side=e.team===this.logic.teams[0].id?-1:1;this.spark(e.team+e.lane,side*6,.8,Z(e.lane),0xff9437,22);this.ctx.audio.hit()}if(this.logic.over(now)){this.finishAt=now;this.ctx.sendToPlayers({locked:true,prompt:'比賽結束'})}}
 protected renderGame(dt:number,now:number){for(const b of this.logic.bombs){const g=this.bombRigs[b.lane];g.position.set(b.x,.52,Z(b.lane));g.rotation.y=b.dir*Math.PI/2;for(const [i,m] of this.lamps[b.lane].entries()){const side=i===0?-1:1;(m.material as THREE.MeshStandardMaterial).color.setHex(b.dir===side&&b.x*side>=3.2?0x86efac:0x334155)}}
 for(const [id,c] of this.chars){const p=this.logic.players[id],side=this.logic.side(id);c.root.position.lerp(new THREE.Vector3(side*8,.12,Z(p.lane)),Math.min(1,dt*17));c.setAnimation(now<p.stunUntil?'hit':now-(this.flash.get(id)??-Infinity)<.3?'attack':'idle')}
 this.engine.canvas.dataset.previewConveyor=JSON.stringify({players:this.ctx.players.map(p=>({...this.logic.players[p.id],side:this.logic.side(p.id)})),bombs:this.logic.bombs,now})}
 protected scores(){return this.logic.scores()}
 protected teams(){return this.logic.teamOf}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>[p.id,'受擊 '+this.logic.hits[this.logic.teamOf[p.id]]+' 次']))}
 protected isOver(){return this.finishAt!==null&&this.now-this.finishAt>=.8}
 protected reconnect(id:string){this.prompt(id,'移動到亮燈軌道',undefined,this.finishAt!==null)}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,this.logic.teams.map(t=>t.name+' 受擊 '+this.logic.hits[t.id]+' / 10').join(' ｜ '),960,126,30,'#fef08a')}
}
export default defineGame({gameId:'155-bomb-conveyor',thumbnail:'💣',instructions:['紅藍隊各在一側，搖桿上下移動至六條軌道的按鈕。','炸彈接近本側按鈕亮起時按鍵，即反轉炸彈；爆炸會暈眩附近隊員。','一隊受10次爆炸立即結束，30秒截止受擊較少者勝。'],controller:{type:'joystick',actionButton:'反轉'},scoring:{unit:'團隊分'},create:ctx=>new Game(ctx)})
