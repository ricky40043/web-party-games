import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,mesh,mat,cylinder} from '@/sdk/expansion-round'
import {RiverLogic,FINISH} from './logic'
type Rig={root:THREE.Group;craft:THREE.Group;obstacles:THREE.Group[];gears:THREE.Mesh[]}
class Game extends ExpansionRound{
 private logic!:RiverLogic;private rigs=new Map<string,Rig>();private finishAt:number|null=null
 constructor(ctx:GameContext){super(ctx,'急流氣墊船競速','左右避海膽｜按鍵提高速度級數')}
 protected setup(){this.logic=new RiverLogic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.finish ?? FINISH);for(const {p,group} of this.stationGrid(5.7,9.2)){box(group,5.2,.08,8.7,0x238eb5,0,.02,0);for(const x of [-2.5,2.5])box(group,.13,.13,8.7,0x7dd3fc,x,.1,0);for(const x of [-.75,.75])for(let z=-3.8;z<4;z+=1)box(group,.045,.035,.5,0xbde7ee,x,.08,z)
 const craft=new THREE.Group();group.add(craft);const hull=ball(craft,.68,p.hex,0,.28,0);hull.scale.set(1,.45,1.4);const fan=cylinder(craft,.42,.15,0x475569,0,.56,.5);fan.rotation.x=Math.PI/2;box(craft,.6,.3,.65,0xe2e8f0,0,.48,-.1);const c=this.character(p.id,craft,0,.35,0);c.root.scale.setScalar(.58);c.setFacing(Math.PI)
 const obstacles=this.logic.obstacles.map(()=>{const o=new THREE.Group();group.add(o);ball(o,.28,0x303b56,0,.3,0);for(let i=0;i<7;i++){const a=i*Math.PI*2/7;const spike=mesh(o,new THREE.ConeGeometry(.085,.27,5),mat(0x9ca3af),Math.sin(a)*.28,.29,Math.cos(a)*.28);spike.rotation.x=Math.PI/2;spike.rotation.z=-a}return o})
 const gears=Array.from({length:6},(_,i)=>box(group,.62,.09,.25,0x334155,(i-2.5)*.7,.12,4.1));this.rigs.set(p.id,{root:group,craft,obstacles,gears})}this.cameraForStations()}
 protected play(i:PlayerInput){if(this.finishAt!==null)return;if(i.inputType==='axis')this.logic.move(i.playerId,Number(i.inputData?.x),this.now);if(i.inputType==='press'&&this.logic.boost(i.playerId,this.now)){this.ctx.audio.tick();this.prompt(i.playerId,'速度 '+this.logic.players[i.playerId].gear+' / 6')}}
 protected simulate(dt:number,now:number){if(this.finishAt!==null)return;for(const id of this.logic.step(dt,now)){this.ctx.audio.fail();const p=this.logic.players[id],r=this.rigs.get(id)!;this.spark(id,r.root.position.x+(p.lane-1)*1.5,r.root.position.y+.5,r.root.position.z+2.8,0xe0f2fe,9);this.prompt(id,'撞擊！速度重置')}if(this.logic.over(now)){this.finishAt=now;this.ctx.sendToPlayers({locked:true,prompt:'比賽結束'})}}
 protected renderGame(dt:number,now:number){for(const [id,r] of this.rigs){const p=this.logic.players[id];r.craft.position.x=THREE.MathUtils.lerp(r.craft.position.x,(p.lane-1)*1.5,Math.min(1,dt*15));r.craft.position.z=2.8;r.craft.position.y=.06+Math.sin(now*8)*.06;r.craft.rotation.y=now<p.stunUntil?now*16:0;this.chars.get(id)!.setAnimation(now<p.stunUntil?'hit':'idle')
 this.logic.obstacles.forEach((o,i)=>{const g=r.obstacles[i],d=o.distance-p.distance;g.visible=o.distance<=this.logic.finish&&d>=-2&&d<26;g.position.set((o.lane-1)*1.5,.04,2.8-d*.27)});r.gears.forEach((g,i)=>(g.material as THREE.MeshStandardMaterial).color.setHex(i<p.gear?0x86efac:0x334155))}
 this.engine.canvas.dataset.previewRiver=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),obstacles:this.logic.obstacles,now})}
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>[p.id,this.logic.players[p.id].finishAt!==null?'完賽':this.logic.players[p.id].distance.toFixed(2)+' m']))}
 protected isOver(){return this.finishAt!==null&&this.now-this.finishAt>=.8}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'終點 '+this.logic.finish+' m｜六段速度')}
}
export default defineGame({gameId:'149-rapid-hovercraft',thumbnail:'🛥️',instructions:['左右搖桿切換位置，按加速鍵提高一級速度，最高六級。','避開海膽，撞擊會暈眩一秒並降回最低速。','首位完成指定距離獲勝，45秒截止。'],controller:{type:'joystick',actionButton:'加速'},scoring:{unit:'競速分'},create:ctx=>new Game(ctx)})
