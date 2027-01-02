import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {LightLogic,START} from './logic'
class Game extends ExpansionRound{
 private logic!:LightLogic
 private rigs=new Map<string,{monster:THREE.Group;light:THREE.Mesh;beam:THREE.Mesh;head:THREE.Mesh;lane:number}>()
 constructor(ctx:GameContext){super(ctx,'極限照光挑戰','等怪獸接近再照光｜太晚就撞到')}
 protected setup(){this.logic=new LightLogic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.options?.rounds)
  const n=this.ctx.players.length,w=n*3.1
  box(this.field,w+1,.3,25,0x283445,0,-.16,-3)
  for(let i=0;i<n;i++){const x=(i-(n-1)/2)*3.1;for(let k=0;k<6;k++)box(this.field,1.45,.025,.07,0x72839a,x,.012,-11+k*3);box(this.field,2.65,.035,.12,0xffce73,x,.02,6.2)}
  for(let i=0;i<=n;i++){const x=(i-n/2)*3.1;box(this.field,.16,.8,25,0x4e5c70,x,.4,-3);for(const z of [-13,-6,1,8]){box(this.field,.3,2.5,.3,0x334155,x,1.25,z);ball(this.field,.13,0xffd36a,x,2.55,z)}}
  this.ctx.players.forEach((p,i)=>{const lane=(i-(n-1)/2)*3.1
   const c=this.character(p.id,this.field,lane,0,7);c.setFacing(Math.PI)
   const light=cylinder(this.field,.18,.65,p.hex,lane+.45,.95,6.55);light.rotation.x=Math.PI/2;c.hold(light,{aimed:true})
   const monster=new THREE.Group();this.field.add(monster)
   const head=ball(monster,.92,0x526179,0,.94,0);box(monster,1.25,.34,.42,0x252c38,0,.8,.7)
   for(const x of [-.42,.42]){ball(monster,.18,0xff5a45,x,1.13,.76);const horn=mesh(monster,new THREE.ConeGeometry(.19,.43,6),mat(0x94a3b8),x,1.85,0);horn.rotation.z=x<0?.35:-.35}
   for(const x of [-.7,.7]){const wheel=cylinder(monster,.38,.25,0x182335,x,.38,0);wheel.rotation.z=Math.PI/2}
   const beam=new THREE.Mesh(new THREE.ConeGeometry(.8,1,16,1,true),new THREE.MeshBasicMaterial({color:0xffe7a0,transparent:true,opacity:.27,side:THREE.DoubleSide,depthWrite:false}));beam.visible=false;this.field.add(beam)
   this.rigs.set(p.id,{monster,light,beam,head,lane})
  });this.camPos.set(0,Math.max(20,w*1.05),32);this.camLook.set(0,0,-3)}
 private sync(){for(const p of this.ctx.players){const s=this.logic.states[p.id];this.prompt(p.id,s.hit?'撞到了！':s.stop!==null?'停住 '+s.stop.toFixed(1)+' m':'等待接近，再照光！',s.points+' 分',s.hit||s.stop!==null)}}
 protected begin(){this.sync()}
 protected play(i:PlayerInput){if(i.inputType!=='press')return;if(this.logic.press(i.playerId,this.now)){this.ctx.audio.success();const r=this.rigs.get(i.playerId);if(r){const p=r.monster.getWorldPosition(new THREE.Vector3());this.spark(i.playerId,p.x,p.y+1.1,p.z,0xffe7a0,9)}this.chars.get(i.playerId)?.setAnimation('attack');this.sync()}}
 protected simulate(_dt:number,now:number){const old=this.logic.round,hit=new Set(Object.keys(this.logic.states).filter(id=>this.logic.states[id].hit));if(this.logic.step(now)){if(this.logic.round!==old)this.ctx.audio.tick();this.sync()}else for(const p of this.ctx.players)if(this.logic.states[p.id].hit&&!hit.has(p.id)){this.ctx.audio.fail();this.chars.get(p.id)?.setAnimation('hit');this.spark(p.id,this.rigs.get(p.id)!.lane,1,7,0xff6b35,8);this.sync()}}
 protected renderGame(_dt:number,now:number){for(const [id,r] of this.rigs){const s=this.logic.states[id],d=this.logic.distance(id,now),z=5.8-d/START*20;r.monster.position.set(r.lane,s.hit?Math.sin(Math.max(0,now-(s.at??now))*10)*.12:0,z);r.monster.rotation.x=s.hit?.23:s.stop!==null?-.15:Math.sin(now*12)*.035;(r.head.material as THREE.MeshStandardMaterial).color.setHex(s.stop!==null?0x93b6bf:s.hit?0xf87171:0x526179);r.beam.visible=s.stop!==null;r.light.visible=!s.hit;if(r.beam.visible){const a=r.light.position.clone(),b=new THREE.Vector3(r.lane,1,z),dir=a.clone().sub(b);r.beam.position.copy(a).addScaledVector(dir,-.5);r.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),dir.clone().normalize());r.beam.scale.y=Math.max(.1,dir.length())}this.chars.get(id)?.setAnimation(s.hit?'lose':s.stop!==null?'victory':'idle')}}
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>[p.id,this.logic.states[p.id].points+' 分']))}
 protected isOver(){return this.logic.done||super.isOver()}
 protected reconnect(){this.sync()}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'第 '+Math.min(this.logic.rounds,this.logic.round+1)+' / '+this.logic.rounds+' 輪',32)}
}
export default defineGame({gameId:'122-flashlight-stop',thumbnail:'🔦',instructions:({rounds})=>['每人的機械怪獸會從遠處以不同速度接近。','越靠近才按照光得分越高，但太晚被撞到就零分；每輪只能按一次。',(rounds?'共 '+rounds+' 輪，':'')+'累計分數最高者勝。'],controller:{type:'single-button',label:'照光！'},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
