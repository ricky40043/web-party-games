import * as THREE from 'three'
import { defineGame, draw, type GameContext, type PlayerInput } from '@/sdk'
import { ExpansionRound, ball, box, cylinder, mesh, mat } from '@/sdk/expansion-round'
import { pinOn } from '@/animations/core/limb-pin'
import { SwitchLogic } from './logic'
const COLORS=['#ef4444','#8b5cf6','#eab308','#22c55e','#f8fafc','#38bdf8','#f97316','#ec4899','#64748b']
const buttons=COLORS.map((color,i)=>({id:String(i),label:'開關 '+(i+1),color}))
class Game extends ExpansionRound{
 private logic!:SwitchLogic
 private reactor=new THREE.Group()
 private core!:THREE.Mesh
 private lamps:THREE.Mesh[]=[]
 private switches:THREE.Group[]=[]
 private homes=new Map<string,THREE.Vector3>()
 private burst=false
 constructor(ctx:GameContext){super(ctx,'爆破開關生存賽','輪流選開關｜安全換人｜爆破淘汰')}
 protected setup(){
  this.logic=new SwitchLogic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.options?.turnSeconds)
  box(this.field,25,.5,18,0x243447,0,-.3,0)
  box(this.field,24,7,.5,0x475569,0,3,-8)
  for(const x of [-10,-5,0,5,10]){box(this.field,.3,6,.6,0x94a3b8,x,3,-7.7);box(this.field,2.7,.26,.15,0x38bdf8,x,5.6,-7.4)}
  for(let j=0;j<14;j++)box(this.field,.8,.045,.32,j%2?0xfbbf24:0x1e293b,(j-6.5)*1.25,.01,7.7)
  this.reactor.position.set(0,.15,-4.3);this.field.add(this.reactor)
  cylinder(this.reactor,2.35,.5,0x111827,0,.2,0)
  this.core=ball(this.reactor,1.9,0x3e536b,0,2.5,0)
  this.core.scale.set(1,1.15,1)
  const ring=mesh(this.reactor,new THREE.TorusGeometry(1.9,.16,8,32),mat(0xf59e0b),0,2.5,0);ring.rotation.x=Math.PI/2
  cylinder(this.reactor,.4,.8,0x94a3b8,0,4.8,0)
  for(const x of [-.65,0,.65])this.lamps.push(ball(this.reactor,.22,0x293548,x,2.6,1.85))
  box(this.field,19,1.05,2.8,0x64748b,0,.52,.4)
  for(let k=0;k<COLORS.length;k++){const g=new THREE.Group();g.position.set((k-4)*1.85,1.1,.9);this.field.add(g);cylinder(g,.58,.2,0x111827,0,.1,0);cylinder(g,.4,.36,COLORS[k],0,.42,0);this.switches.push(g)}
  this.ctx.players.forEach((p,i)=>{const x=(i-(this.ctx.players.length-1)/2)*2.45,z=5.5;const c=this.character(p.id,this.field,x,0,z);this.homes.set(p.id,new THREE.Vector3(x,0,z));c.setFacing(Math.PI)})
  this.camPos.set(0,15,27);this.camLook.set(0,1,0)
 }
 private sync(){for(const p of this.ctx.players){const alive=this.logic.alive.includes(p.id),mine=p.id===this.logic.current&&this.logic.revealAt===null;this.ctx.sendToPlayers({buttons:buttons.slice(0,Math.max(3,this.logic.alive.length+1)),enabled:this.logic.available.map(String),columns:3,locked:!mine||!alive||this.logic.over,prompt:!alive?'你已出局':mine?'輪到你，選一個開關！':'等待結果…',score:alive?'存活':'出局'},[p.id])}}
 protected begin(){this.sync()}
 protected play(i:PlayerInput){if(i.inputType!=='press')return;const raw=i.inputData?.id;if(typeof raw!=='string'||!/^\d$/.test(raw))return;if(this.logic.choose(i.playerId,Number(raw),this.now)){this.burst=false;this.ctx.audio.tick();this.sync()}}
 protected simulate(_dt:number,now:number){if(this.logic.revealAt!==null&&this.logic.victim&&!this.burst&&now-this.logic.revealAt>.6){this.burst=true;this.spark(this.logic.victim,0,2.8,-4,0xff823a,24);this.particles.spawnDust(0,1.6,-4,10);this.ctx.audio.fail()}if(this.logic.step(now)){if(this.logic.revealAt!==null)this.burst=false;this.ctx.audio.tick();this.sync()}}
 protected renderGame(dt:number,now:number){const reveal=this.logic.revealAt!==null,age=reveal?now-this.logic.revealAt!:0,bad=!!this.logic.victim
  const count=Math.max(3,this.logic.alive.length+1)
  this.switches.forEach((s,k)=>{s.visible=k<count;s.position.x=(k-(count-1)/2)*1.85;s.children[1].position.y=this.logic.available.includes(k)?.42:.24})
  ;(this.core.material as THREE.MeshStandardMaterial).color.setHex(reveal?(bad&&age>.6?0xff6b35:bad?0xcc3344:0x22c55e):0x3e536b)
  this.reactor.scale.setScalar(1+(reveal&&bad?Math.sin(age*24)*.04+Math.max(0,age-.6)*.35:0))
  this.lamps.forEach((l,j)=>(l.material as THREE.MeshStandardMaterial).color.setHex(reveal&&bad&&j>=Math.floor(age*3)?0xff3b30:reveal&&!bad?0x4ade80:0x293548))
  this.chars.forEach((c,id)=>{const home=this.homes.get(id)!,alive=this.logic.alive.includes(id),active=id===this.logic.current;let target=home;if(active&&!this.logic.over)target=new THREE.Vector3(reveal?(this.logic.selected-(count-1)/2)*1.85:0,0,2.05);else if(!alive)target=new THREE.Vector3(home.x,0,7.9);c.root.position.lerp(target,Math.min(1,dt*8));c.setLabelVisible((!active||this.logic.over)&&c.root.position.distanceTo(target)<1);const cap=active&&reveal?this.switches[this.logic.selected]:undefined,pressing=!!cap&&age<.55&&c.root.position.distanceTo(target)<.5
   c.pin(pressing?{rightHand:pinOn(cap!,{x:0,y:cap!.children[1].position.y+.21,z:.12},{fingers:{x:0,y:-.3,z:-1},palm:{x:0,y:-1,z:0},fist:.15})}:null)
   c.setAnimation(!alive?'lose':active&&reveal&&!pressing&&age>=.55?(bad?'hit':'jump'):'idle')})
 }
 protected scores(){return this.logic.scores()}
 protected isOver(){return this.logic.over||super.isOver()}
 protected reconnect(){this.sync()}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,this.logic.revealAt!==null?(this.ctx.player(this.logic.current)?.name??'玩家')+(this.logic.victim?'：危險！準備爆破！':'：安全！'):(this.ctx.player(this.logic.current)?.name??'玩家')+' 選擇開關 '+Math.max(0,this.logic.deadline-this.now).toFixed(1)+' 秒',34,'剩餘 '+this.logic.alive.length+' 人')}
}
export default defineGame({gameId:'118-switch-survivor',thumbnail:'💥',instructions:['輪到你時選一個尚未使用的開關。','安全就換下一人；危險開關使你被淘汰，重新配置開關。','四秒沒選會自動選，最後存活者勝；60秒到時所有存活者平手。'],controller:{type:'multi-button',buttons,columns:3},scoring:{unit:'名次分'},create:ctx=>new Game(ctx)})
