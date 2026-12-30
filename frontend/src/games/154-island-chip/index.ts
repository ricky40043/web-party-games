import * as THREE from 'three'
import {defineGame,draw,three,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BALL,ChipLogic,HOLE,ISLAND,TEE} from './logic'
const S=.37
type Rig={ball:THREE.Mesh;arrow:THREE.Group;meter:THREE.Mesh;club:THREE.Group}
/** The club is modelled hanging down from the hands: flip it into the upright-prop frame. */
const CLUB=three.HOLD_UPRIGHT.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),Math.PI))
class Game extends ExpansionRound{
 private logic!:ChipLogic;private rigs=new Map<string,Rig>()
 constructor(ctx:GameContext){super(ctx,'島嶼短桿高爾夫','左右瞄準｜上下調力量｜一球定勝負')}
 protected setup(){this.logic=new ChipLogic(this.ctx.players.map(p=>p.id), this.ctx.options?.aimSeconds);for(const {p,group} of this.stationGrid(5.2,8.8)){box(group,4.95,.05,8.4,0x37a1c4,0,.02,0);const teeZ=2.9,z=teeZ-HOLE*S;cylinder(group,TEE*S,.22,0xbab38b,0,.10,teeZ);cylinder(group,1.06,.06,0x5ca65a,0,.24,teeZ);cylinder(group,ISLAND*S,.33,0xb48b5b,0,.17,z);cylinder(group,ISLAND*S,.07,0x70b45d,0,.37,z);cylinder(group,.092,.015,0x202c38,0,.41,z);cylinder(group,.025,1.25,0xe2e8f0,0,1.01,z);box(group,.42,.25,.035,0xf87171,.19,1.49,z)
 const arrow=new THREE.Group();group.add(arrow);arrow.position.set(0,.31,teeZ);box(arrow,.065,.045,.85,p.hex,0,0,-.42);const tip=mesh(arrow,new THREE.ConeGeometry(.14,.3,3),mat(p.hex),0,0,-.98);tip.rotation.x=-Math.PI/2
 const b=ball(group,BALL*S,0xffffff,0,.43,teeZ);const c=this.character(p.id,group,-.65,.28,teeZ+.38);c.root.scale.setScalar(.62);c.setFacing(Math.PI*.8);const club=new THREE.Group();c.root.add(club);club.position.set(.4,.56,.2);c.hold(club,{turn:CLUB,grip:new THREE.Vector3(0,-.05,0),both:true});cylinder(club,.035,.8,0x64748b,0,-.3,0);box(club,.26,.10,.15,0x334155,.08,-.71,0)
 box(group,1.45,.07,.18,0x334155,0,.08,4);const meter=box(group,1.45,.08,.14,0xfbbf24,0,.13,4);this.rigs.set(p.id,{ball:b,arrow,meter,club})}this.cameraForStations()}
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.set(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y));if(i.inputType==='press'&&this.logic.shoot(i.playerId,this.now)){this.ctx.audio.whoosh();this.prompt(i.playerId,'擊球中！',undefined,true)}}
 protected simulate(dt:number,now:number){this.logic.step(dt,now)}
 private landedFx=new Set<string>()
 protected renderGame(_dt:number,now:number){for(const [id,r] of this.rigs){const p=this.logic.players[id],f=p.shotAt===null?0:Math.max(0,Math.min(1,(now-p.shotAt)/2.1));r.arrow.rotation.y=-p.angle;r.arrow.scale.z=.3+p.power;r.arrow.visible=p.shotAt===null;r.meter.scale.x=Math.max(.03,p.power);r.ball.position.set(p.landingX*S*f,.43+Math.sin(Math.PI*f)*2.1-(p.miss?Math.max(0,f-.85)*2:0),2.9-p.landingY*S*f);r.ball.visible=!(p.miss&&f>=1);if(this.started&&p.shotAt!==null&&f>=1&&!this.landedFx.has(id)){this.landedFx.add(id);const v=r.ball.getWorldPosition(new THREE.Vector3());if(p.miss)this.particles.spawnSparks(v.x,Math.max(.05,v.y),v.z,0x7dd3fc,12);else{this.particles.spawnDust(v.x,v.y,v.z,3);this.spark(id,v.x,v.y+.15,v.z,0xffdf94,7)}}r.club.rotation.x=p.shotAt!==null&&f<.4?-Math.sin(f/.4*Math.PI)*1.8:0;this.chars.get(id)!.setAnimation(p.shotAt!==null&&f<.3?'attack':p.shotAt!==null&&f>=1?(p.miss?'lose':'idle'):'idle')}
 this.engine.canvas.dataset.previewChip=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),now})}
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>{const s=this.logic.players[p.id];return [p.id,s.shotAt===null?'未擊球':s.miss?'落水':s.distance===0?'進洞！':s.distance.toFixed(2)+' m']}))}
 protected disconnect(id:string){this.logic.clear(id)}
 protected reconnect(id:string){this.prompt(id,'調整方向及力量',undefined,this.logic.players[id].shotAt!==null)}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,this.now<this.logic.aimSeconds?this.logic.aimSeconds+' 秒內擊球｜力量條越長飛越遠':'距離洞口最近者勝',27)}
}
export default defineGame({gameId:'154-island-chip',thumbnail:'⛳',instructions:({aimSeconds})=>['搖桿左右微調瞄準角度，上下調整擊球力量。','每人僅一球，'+(aimSeconds?aimSeconds+' 秒未擊球':'時間到未擊球')+'將自動擊球；球飛過水面，落島上距洞最近勝。','進洞最高分，落水0分。'],controller:{type:'joystick',actionButton:'擊球'},scoring:{unit:'精準分'},create:ctx=>new Game(ctx)})
