import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder,mesh,mat,clamp} from '@/sdk/expansion-round'
import {DerbyLogic,ballAt} from './logic'
type Rig={station:THREE.Group;arm:THREE.Group;bat:THREE.Group;pitch:THREE.Mesh;flight:THREE.Mesh;lastFeedback:number;hit:boolean}
class Game extends ExpansionRound{
 private logic!:DerbyLogic
 private rigs=new Map<string,Rig>()
 constructor(ctx:GameContext){super(ctx,'棒球打擊王','看發球機動作｜球進打擊區時揮棒')}
 protected setup(){
  this.logic=new DerbyLogic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.options?.balls);this.cameraForStations()
  for(const {p,group} of this.stationGrid(5.2,7.5)){
   box(group,4.85,.08,7.1,0x68a65d,0,.04,0)
   for(let j=0;j<5;j++)box(group,.8,.014,6.75,j%2?0x73ad64:0x649e5b,(j-2)*.94,.087,0)
   box(group,2.8,.035,1.95,0xc99768,0,.11,1.6)
   box(group,.13,.02,5.3,0xfaf5dc,-1.8,.09,0);box(group,.13,.02,5.3,0xfaf5dc,1.8,.09,0)
   const plate=box(group,.85,.055,.7,0xf8fafc,0,.12,1.7);plate.rotation.y=Math.PI/4
   box(group,1.25,.6,.85,0x334155,0,.3,-2.45)
   box(group,1.05,1,.7,0xe59b36,0,.95,-2.45)
   const wheel=mesh(group,new THREE.TorusGeometry(.4,.09,8,18),mat(0x27354b),0,1.6,-2.44);wheel.rotation.y=Math.PI/2
   const arm=new THREE.Group();arm.position.set(0,1.1,-2.45);group.add(arm)
   box(arm,.17,.15,.8,0xe8b252,0,0,.37);ball(arm,.16,0xf8fafc,0,0,.76)
   const c=this.character(p.id,group,-.65,0,1.75);c.setFacing(Math.PI)
   const bat=new THREE.Group();bat.position.set(-.45,1.05,1.75);group.add(bat)
   const handle=cylinder(bat,.07,.72,0x8b5e34,0,0,-.16);handle.rotation.x=Math.PI/2
   const barrel=cylinder(bat,.13,.83,0xe3b074,0,0,.52);barrel.rotation.x=Math.PI/2
   c.hold(bat,{grip:new THREE.Vector3(0,0,-.38),both:true})
   const pitch=ball(group,.15,0xfff9ed),flight=ball(group,.15,0xfff9ed);pitch.visible=false;flight.visible=false
   for(const m of [pitch,flight]){const seam=mesh(m,new THREE.TorusGeometry(.14,.012,5,16),mat(0xe75a51));seam.rotation.y=.6}
   const zone=mesh(group,new THREE.TorusGeometry(.43,.035,6,20),mat(p.hex),0,.15,1.7);zone.rotation.x=Math.PI/2
   this.rigs.set(p.id,{station:group,arm,bat,pitch,flight,lastFeedback:-Infinity,hit:false})
  }
 }
 protected play(i:PlayerInput){
  if(i.inputType!=='press')return
  const at=Math.max(0,this.ctx.gameTime()-clamp((this.ctx.now()-this.ctx.inputTime(i))/1000,0,.18))
  const e=this.logic.swing(i.playerId,at);if(!e.accepted)return
  const r=this.rigs.get(i.playerId)!;r.lastFeedback=this.now;r.hit=e.hit
  this.chars.get(i.playerId)?.setAnimation('swing',1.6)
  if(e.hit){this.ctx.audio.hit();const p=r.station.position;this.spark(i.playerId,p.x,p.y+1.1,p.z+1.7,0xffd23f,13);this.particles.spawnDust(p.x,p.y+.2,p.z+1.7,3)}
  else this.ctx.audio.whoosh()
  this.prompt(i.playerId,e.hit?'擊中！':'繼續看球',this.logic.scores()[i.playerId]+' / 指定球數')
 }
 protected simulate(_dt:number,_now:number){}
 protected renderGame(_dt:number,now:number){
  const p=this.logic.current(now)
  this.engine.canvas.dataset.previewPitch=JSON.stringify({now,impact:p?.impact??null,pitch:p?.id??null})
  for(const [id,r] of this.rigs){
   const b=this.logic.batters[id],age=now-b.last,hitAge=now-b.lastHit
   r.arm.rotation.x=p&&now<p.release?-.9*Math.sin(Math.PI*clamp((now-p.start)/(p.release-p.start),0,1)):0
   r.bat.rotation.y=age<.28?-1.1+3.1*Math.sin(Math.PI*clamp(age/.28,0,1)):-1.1
   r.pitch.visible=!!p&&now>=p.release&&!b.hit.has(p.id)
   if(p&&r.pitch.visible){const v=ballAt(p,now);r.pitch.position.set(v.x,v.y,v.z);r.pitch.rotation.x=now*14}
   r.flight.visible=hitAge>=0&&hitAge<.62
   if(r.flight.visible){r.flight.position.set(hitAge*1.2,1.1+5*hitAge-4*hitAge*hitAge,1.7-hitAge*7.5);r.flight.rotation.x=now*20;r.flight.scale.setScalar(1+.22*Math.max(0,1-hitAge*4))}
   if(age>.32)this.chars.get(id)?.setAnimation('idle')
  }
 }
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(Object.entries(this.scores()).map(([id,s])=>[id,s+' / '+this.logic.pitches.length+' 球']))}
 protected isOver(){return this.logic.over(this.now)||super.isOver()}
 protected reconnect(id:string){this.prompt(id,'球到打擊區才揮棒',this.logic.scores()[id]+' / 指定球數')}
 protected extraHud(g:CanvasRenderingContext2D){const sent=this.logic.pitches.filter(p=>p.release<=this.now).length;draw.statusLine(g,'投球 '+sent+' / '+this.logic.pitches.length,30);for(const r of this.rigs.values()){if(this.now-r.lastFeedback<.35){const v=r.station.position.clone().add(new THREE.Vector3(0,3.3,1.5)).project(this.engine.camera);draw.text(g,r.hit?'擊中！':'揮空',(v.x+1)*960,(1-v.y)*540,28,r.hit?'#fef08a':'#fca5a5')}}}
}
export default defineGame({gameId:'123-baseball-derby',thumbnail:'⚾',instructions:({balls})=>['觀察發球機的預備動作，快球、慢球及變化球會以不同速度飛來。','球進入打擊區時按下揮棒鍵，太早或太晚都會揮空。',(balls?'共 '+balls+' 球，':'')+'命中最多者獲勝。'],controller:{type:'single-button',label:'揮棒！'},scoring:{unit:'球'},create:ctx=>new Game(ctx)})
