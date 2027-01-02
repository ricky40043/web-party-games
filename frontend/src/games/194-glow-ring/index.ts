import * as THREE from 'three'
import { defineGame,draw,type GameContext } from '@/sdk'
import { ball,cylinder,mesh,mat } from '@/sdk/expansion-round'
import { BatchStage } from '@/sdk/batch-176-stage'
import { Logic } from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"光球拳擊擂台","沿環跑到亮球｜近距離拳擊")}
 private targets:THREE.Mesh[][]=[[],[]];private centers=[-4.8,4.8]
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.goal);this.arena(19,10,0x536482);for(let s=0;s<2;s++){const cx=this.centers[s],color=s===0?0xe67b78:0x5fa9e4;cylinder(this.field,3.7,.24,color,cx,.15,0);cylinder(this.field,3.5,.10,0x394861,cx,.29,0);for(let i=0;i<8;i++){const a=i*Math.PI/4,x=cx+Math.cos(a)*2.5,z=Math.sin(a)*2.5;cylinder(this.field,.075,2.45,0x9aacc4,x,1.5,z);const m=ball(this.field,.42,0x76869e,x,1.13,z);this.targets[s].push(m)}for(let i=0;i<4;i++){const a=i*Math.PI/2+Math.PI/4,x=cx+Math.cos(a)*3.6,z=Math.sin(a)*3.6;cylinder(this.field,.09,1.2,0xebe9df,x,.9,z)}const ring=mesh(this.field,new THREE.TorusGeometry(s===0?1.65:3.25,.04,6,48),mat(color),cx,.38,0);ring.rotation.x=Math.PI/2}this.characters(.7);this.camPos.set(0,17,24);this.camLook.set(0,.5,0)}
 private previousTarget=[-1,-1];private lastAngle=new Map<string,number>()
 protected renderGame(_dt:number,now:number){for(let s=0;s<2;s++){const old=this.previousTarget[s],next=this.logic.active[s];if(this.started&&old>=0&&old!==next){const v=this.targets[s][old].getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y,v.z,0xffdf73,12)}this.previousTarget[s]=next}for(let s=0;s<2;s++)this.targets[s].forEach((m,i)=>{const lit=this.logic.active[s]===i,material=m.material as THREE.MeshStandardMaterial;material.color.setHex(lit?0xffdc54:0x76869e);material.emissive.setHex(lit?0xdca11f:0);m.scale.setScalar(lit?1.12+.09*Math.sin(now*10):1)});for(const id of this.logic.ids){const p=this.logic.players[id],s=this.logic.side(id),a=this.logic.angles[id],r=s===0?1.65:3.25;const c=this.chars.get(id)!;c.root.position.set(this.centers[s]+Math.cos(a)*r,.4,Math.sin(a)*r);const da=a-(this.lastAngle.get(id)??a),running=now-p.last>=.22&&Math.hypot(p.dx,p.dz)>.15&&Math.abs(da)>1e-4;this.lastAngle.set(id,a);if(running)c.setFacing(Math.atan2(-Math.sin(a)*Math.sign(da),Math.cos(a)*Math.sign(da)));else if(now-p.last<.22||Math.hypot(p.dx,p.dz)<=.15)c.setFacing(Math.atan2(Math.cos(a)*(s===0?1:-1),Math.sin(a)*(s===0?1:-1)));c.setAnimation(now-p.last<.22?'attack':Math.hypot(p.dx,p.dz)>.15?'run':'idle')}this.snapshot(now,{solo:this.logic.solo,active:this.logic.active,angles:this.logic.angles})}
 protected status(id:string){return (id===this.logic.solo?'內圈':'外圈')+'｜亮球 '+(this.logic.active[this.logic.side(id)]+1)+'｜隊伍 '+this.logic.total(this.logic.side(id))+'/'+this.logic.goal+''}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'內圈 '+this.logic.total(0)+'/'+this.logic.goal+'　｜　外圈 '+this.logic.total(1)+'/'+this.logic.goal+'')}
 protected details() {
  const g = this.logic
  const totals = ['內圈 ' + g.total(0) + ' 分', '外圈 ' + g.total(1) + ' 分']
  return Object.fromEntries(g.ids.map(id => [id, totals[g.side(id)]]))
 }
 protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"194-glow-ring",thumbnail:"🥊",instructions: ({ goal }) => ["兩方各有八個拳擊球，只有亮起的球能得分。","搖桿控制角色沿環移動，靠近亮球再按拳擊。","單人對抗多人，"+(goal ? `先得 ${goal} 分` : "先達目標")+"或時間到分數最高就贏。"],controller:{"type":"joystick","actionButton":"拳擊"},scoring:{unit:"分"},create:ctx=>new Game(ctx)})
