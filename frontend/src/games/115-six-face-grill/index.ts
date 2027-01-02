import * as THREE from 'three'
import { defineGame, three, type GameContext, type PlayerInput } from '@/sdk'
import { ExpansionRound, ball, box, cylinder, mesh, mat, power } from '@/sdk/expansion-round'
import { GrillLogic } from './logic'
const normals=[new THREE.Vector3(1,0,0),new THREE.Vector3(0,1,0),new THREE.Vector3(-1,0,0),new THREE.Vector3(0,0,1),new THREE.Vector3(0,-1,0),new THREE.Vector3(0,0,-1)]
const materialIndex=[0,2,1,4,3,5]
const orientations=normals.map(n=>new THREE.Quaternion().setFromUnitVectors(n,new THREE.Vector3(0,-1,0)))
class Game extends ExpansionRound{
 private logic!:GrillLogic
 private rigs=new Map<string,{pan:THREE.Group;cube:THREE.Mesh<THREE.BoxGeometry,THREE.MeshStandardMaterial[]>;ready:THREE.Mesh;group:THREE.Group}>()
 private last=new Map<string,number>()
 private raw=new THREE.Color(0xe78e87)
 private done=new THREE.Color(0x713819)
 constructor(ctx:GameContext){super(ctx,'六面煎煎樂','煎熟一面再翻｜太大力會掉鍋')}
 protected setup(){this.logic=new GrillLogic(this.ctx.players.map(p=>p.id), (this.ctx.options?.cookMs ?? 1650) / 1000);this.cameraForStations();for(const {p,group} of this.stationGrid(5.2,6.5)){
  const cook=this.character(p.id,group,-1.15,0,-1.5);cook.setFacing(.5)
  const spatula=new THREE.Group();cook.root.add(spatula);box(spatula,.05,.62,.05,0x7c4a2b,0,.18,0);box(spatula,.3,.36,.03,0xc7ced8,0,.64,0);cook.hold(spatula,{turn:three.HOLD_UPRIGHT})
  box(group,3.6,1,2.8,0xc9a37b,0,.5,.4)
  box(group,3.7,.09,2.9,0xf5e6c8,0,1.02,.4)
  for(let j=0;j<3;j++){box(group,.6,.32,.12,0x8b6246,(j-1)*.92,.53,1.82);ball(group,.065,0xf8d68a,(j-1)*.92,.53,1.91)}
  box(group,2.5,.14,2.5,0x111827,0,1.08,.4)
  const pan=new THREE.Group();pan.position.set(0,1.21,.4);group.add(pan)
  cylinder(pan,1.12,.16,0x364152,0,0,0)
  const rim=mesh(pan,new THREE.TorusGeometry(1.08,.10,8,28),mat(0x9ca3af),0,.12,0);rim.rotation.x=Math.PI/2
  box(pan,.23,.12,1.4,0x1f2937,0,.08,1.66)
  const cube=mesh(group,new THREE.BoxGeometry(.72,.72,.72),Array.from({length:6},()=>mat(0xe78e87)),0,1.68,.4) as THREE.Mesh<THREE.BoxGeometry,THREE.MeshStandardMaterial[]>
  const ready=ball(group,.18,0x22c55e,1.25,1.4,.4);ready.visible=false
  this.rigs.set(p.id,{pan,cube,ready,group})
 }}
 protected play(i:PlayerInput){if(i.inputType!=='swing')return;const id=i.playerId;if(this.logic.flip(id,power(i.inputData?.power),this.now)){this.ctx.audio.whoosh();this.chars.get(id)?.setAnimation('attack',1.5);const r=this.rigs.get(id);if(r){const pos=r.pan.getWorldPosition(new THREE.Vector3());if(this.logic.cooks[id].spillUntil>this.now){this.ctx.audio.fail();this.spark(id,pos.x,pos.y+.4,pos.z,0xf97316,8)}else this.particles.spawnDust(pos.x,pos.y+.3,pos.z,3)}}}
 protected simulate(dt:number,now:number){this.logic.step(dt,now);for(const p of this.ctx.players){const s=this.logic.cooks[p.id],count=s.heat.filter(h=>h>=this.logic.cookMs).length;if(now-(this.last.get(p.id)??-1)>.45){this.last.set(p.id,now);this.prompt(p.id,s.spillUntil>now?'掉鍋！重新開始':s.heat[s.face]>=this.logic.cookMs?'熟了！向上翻鍋':'正在煎…',count+'/6 面')}}}
 protected renderGame(dt:number,now:number){for(const [id,r] of this.rigs){const s=this.logic.cooks[id];const air=Math.max(0,s.airUntil-now)
  const pose=this.logic.pose(id,now)
  r.pan.rotation.x=pose.tilt
  r.cube.quaternion.slerp(orientations[s.face],Math.min(1,dt*14+.02))
  r.cube.position.set(pose.x,1.68+pose.lift,.4)
  r.cube.visible=pose.scale>0
  r.cube.scale.setScalar(pose.scale)
  s.heat.forEach((h,j)=>r.cube.material[materialIndex[j]].color.copy(this.raw).lerp(this.done,h/this.logic.cookMs));const ready=s.heat[s.face]>=this.logic.cookMs&&air===0&&s.spillUntil<=now;if(ready&&!r.ready.visible&&this.started){const p=r.ready.getWorldPosition(new THREE.Vector3());this.spark(id,p.x,p.y,p.z,0x4ade80,7)}r.ready.visible=ready;r.ready.scale.setScalar(ready?1+.22*Math.sin(now*9):1);if(air===0)this.chars.get(id)?.setAnimation('idle')}}
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(Object.entries(this.logic.cooks).map(([id,s])=>[id,s.heat.filter(h=>h>=this.logic.cookMs).length+'/6 面熟・總熟度 '+(s.heat.reduce((a,b)=>a+b/this.logic.cookMs,0)/6*100).toFixed(1)+'%']))}
 protected isOver(){return !!this.logic.winner||super.isOver()}
}
export default defineGame({gameId:'115-six-face-grill',thumbnail:'🍳',instructions:['等待方塊接觸鍋底的面變熟，綠燈亮起就可以翻面。','向上揮手機或按住放開，適中力道翻到下一面；太大力掉出鍋外，六面全部重來。','最先煎熟六面的人獲勝，40 秒未完成依熟度排名。'],controller:{type:'swing',swingDirection:'up',safetyNotice:true},scoring:{unit:'面'},create:ctx=>new Game(ctx)})
