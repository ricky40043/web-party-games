import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,mesh,mat} from '@/sdk/expansion-round'
import {FishLogic,OBSTACLES,FINISH} from './logic'
const SCALE=.27
class Game extends ExpansionRound{
 private logic!:FishLogic;private fish!:THREE.Group;private rigs=new Map<string,THREE.Group>();private finishAt:number|null=null
 constructor(ctx:GameContext){super(ctx,'巨魚追逐逃生賽','連打游泳｜接近水雷時潛水')}
 protected setup(){this.logic=new FishLogic(this.ctx.players.map(p=>p.id),this.ctx.duration,this.ctx.options?.finish ?? FINISH);const n=this.ctx.players.length,w=n*2.25
 box(this.field,w+1,.45,(this.logic.finish+18)*SCALE,0x167da9,0,-.5,-(this.logic.finish-18)*SCALE/2)
 for(const [i,p] of this.ctx.players.entries()){const x=(i-(n-1)/2)*2.25
 box(this.field,2.12,.03,(this.logic.finish+17)*SCALE,0x279eb8,x,-.2,-(this.logic.finish-17)*SCALE/2)
 for(let j=0;j<16;j++)box(this.field,.08,.07,.75,0xe2f8ff,x+1.1,-.13,3-j*2)
 for(const d of OBSTACLES)if(d<this.logic.finish){const y=-d*SCALE;ball(this.field,.39,0x343d4d,x,.12,y);for(let j=0;j<6;j++){const a=j*Math.PI/3;const spike=mesh(this.field,new THREE.ConeGeometry(.095,.24,5),mat(0xffc95e),x+Math.sin(a)*.42,.16,y+Math.cos(a)*.42);spike.rotation.set(Math.PI/2,0,-a)}ball(this.field,.095,0xfb7185,x,.47,y)}
 const rig=new THREE.Group();rig.position.x=x;this.field.add(rig);const c=this.character(p.id,rig);c.root.scale.setScalar(.73);c.setFacing(Math.PI);this.rigs.set(p.id,rig)
 }
 box(this.field,w+1,.12,.6,0xfef3c7,0,-.09,-this.logic.finish*SCALE);for(let i=0;i<n*2;i++)box(this.field,.85,.12,.6,i%2?0x334155:0xf8fafc,(i-(n*2-1)/2)*1.125,-.06,-this.logic.finish*SCALE)
 this.fish=new THREE.Group();this.field.add(this.fish);this.buildFish(Math.min(w*.46,4.6))
 this.camPos.set(0,Math.max(17,w*1.15),17);this.camLook.set(0,0,-10)}
 private tail=new THREE.Group()
 /** A real chaser: striped back, pale belly, side fins, a swishing tail and an open mouth full of teeth. */
 private buildFish(half:number){
  const skin=new THREE.MeshStandardMaterial({color:0xf0622d,roughness:.42}),stripe=new THREE.MeshStandardMaterial({color:0x8f2413,roughness:.45}),belly=new THREE.MeshStandardMaterial({color:0xffe3bd,roughness:.5}),mouth=new THREE.MeshStandardMaterial({color:0x5b0f1c,roughness:.7})
  const part=(g:THREE.BufferGeometry,m:THREE.Material,x:number,y:number,z:number,sx=1,sy=1,sz=1)=>{const o=mesh(this.fish,g,m,x,y,z);o.scale.set(sx,sy,sz);o.userData.skipDetailedPbr=true;return o}
  const round=new THREE.SphereGeometry(1,32,20)
  part(round,skin,0,.25,.5,half,.85,1.9)
  part(round,belly,0,.02,.35,half*.97,.72,1.85)
  for(const [z,s] of [[-.35,.965],[.45,1.0],[1.2,.9]])part(new THREE.TorusGeometry(1,.09,8,40,Math.PI),stripe,0,.27,z,half*s,.86*s,1.6)
  part(round,mouth,0,.12,-1.12,half*.72,.38,.55)
  for(let k=0;k<9;k++){const x=(k/8-.5)*half*1.25,z=-1.5+Math.abs(k-4)*.055;part(new THREE.ConeGeometry(.12,.34,5),belly,x,.4,z).rotation.x=Math.PI;part(new THREE.ConeGeometry(.1,.26,5),belly,x+.08,-.08,z)}
  for(const s of [-1,1]){
   ball(this.fish,.34,0xffffff,s*half*.5,.86,-.75);ball(this.fish,.17,0x111827,s*half*.5,.96,-1.0)
   const brow=part(new THREE.BoxGeometry(.7,.12,.2),stripe,s*half*.5,1.22,-.82);brow.rotation.z=s*.42
   const fin=part(new THREE.ConeGeometry(.55,1.3,4),stripe,s*(half+.25),.15,.7,1,1,.25);fin.rotation.set(Math.PI/2,0,-s*1.1)
  }
  part(new THREE.ConeGeometry(.6,1.15,4),stripe,0,1.35,.6,.28,1,1.3)
  this.fish.add(this.tail);this.tail.position.set(0,.3,2.2)
  for(const s of [-1,1]){const lobe=mesh(this.tail,new THREE.ConeGeometry(.55,1.5,4),stripe,s*.5,.05,.55);lobe.scale.set(1,1,.35);lobe.rotation.set(Math.PI/2,0,-s*.65);lobe.userData.skipDetailedPbr=true}
 }
 protected play(i:PlayerInput){if(i.inputType!=='press'||this.finishAt!==null)return;const id=i.inputData?.id;if(id==='swim'&&this.logic.stroke(i.playerId,this.now))this.ctx.audio.tick();if(id==='dive'&&this.logic.dive(i.playerId,this.now))this.ctx.audio.whoosh()}
 protected simulate(dt:number,now:number){if(this.finishAt!==null)return;const e=this.logic.step(dt,now);for(const id of e.hits){const p=this.logic.players[id];this.ctx.audio.fail();this.spark(id,this.rigs.get(id)!.position.x,.1,-p.pos*SCALE,0xffffff,9);this.prompt(id,'撞到水雷！減速')}for(const id of e.caught){this.ctx.audio.fail();this.prompt(id,'被巨魚追上！',undefined,true)}for(const id of e.finished){this.ctx.audio.success();this.prompt(id,'逃生成功！',undefined,true)}if(this.logic.over(now)){this.finishAt=now;this.ctx.sendToPlayers({locked:true,prompt:'比賽結束'})}}
 protected renderGame(_dt:number,now:number){/* the mouth, not the middle of the body, marks how close it is */this.fish.scale.y=.66;this.fish.position.set(0,-.12+Math.sin(now*4)*.08,-this.logic.fish*SCALE+1.5);this.fish.rotation.y=Math.sin(now*3)*.055;this.tail.rotation.y=Math.sin(now*9)*.5
 for(const [id,r] of this.rigs){const p=this.logic.players[id],c=this.chars.get(id)!;r.position.z=-p.pos*SCALE;r.position.y=p.outAt!==null?Math.max(-1.5,-(now-p.outAt)*3):now<p.diveUntil?-.85:.04+Math.sin(now*8)*.07;r.visible=p.outAt===null||now-p.outAt<.9;c.setAnimation(p.outAt!==null?'lose':p.finishAt!==null?'victory':now<p.stunUntil?'hit':p.speed>.4?'run':'idle')}
 this.engine.canvas.dataset.previewFish=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),obstacles:OBSTACLES,now})}
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>{const s=this.logic.players[p.id];return [p.id,s.finishAt!==null?'逃出！':s.outAt!==null?'被追上':s.pos.toFixed(1)+' m']}))}
 protected isOver(){return this.finishAt!==null&&this.now-this.finishAt>=1.15}
 protected reconnect(id:string){const p=this.logic.players[id];this.prompt(id,'連打游泳，閃避水雷',p.pos.toFixed(0)+' m',p.outAt!==null||this.finishAt!==null)}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'巨魚追擊｜距離終點 '+this.logic.finish+' m',29)}
}
export default defineGame({gameId:'139-fish-escape',thumbnail:'🐟',instructions:['快速連按游泳鍵增加速度，巨魚從後方持續追趕。','靠近水雷時按潛水，潛水期間無法划水；碰撞會暈眩減速。','先達終點獲勝；45秒內無人到達終點則平手。'],controller:{type:'multi-button',buttons:[{id:'swim',label:'游泳！',color:'#0284c7'},{id:'dive',label:'潛水',color:'#0f766e'}]},scoring:{unit:'逃生分'},create:ctx=>new Game(ctx)})
