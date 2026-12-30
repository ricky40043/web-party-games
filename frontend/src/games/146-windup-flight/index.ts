import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,mesh,mat,cylinder} from '@/sdk/expansion-round'
import {MechaLogic} from './logic'
class Game extends ExpansionRound{
 private logic!:MechaLogic;private rigs=new Map<string,{plane:THREE.Group;rotor:THREE.Mesh;meter:THREE.Mesh}>()
 constructor(ctx:GameContext){super(ctx,'發條飛行競賽','雙鍵配對上發條｜時間到自動起飛')}
 protected setup(){this.logic=new MechaLogic(this.ctx.players.map(p=>p.id), this.ctx.options?.windupSeconds,this.ctx.duration);const n=this.ctx.players.length,w=n*2.45
 box(this.field,w+1,.32,22,0x6da374,0,-.2,-5);for(let k=0;k<4;k++)for(const s of [-1,1]){const m=box(this.field,.12,1.1,.12,0xf8fafc,s*(w/2+.32),.5,-1.3-k*5.3);m.castShadow=true;box(this.field,.08,.42,.75,k%2?0xf97316:0x38bdf8,s*(w/2+.32),.9,-.95-k*5.3)};for(const [i,p] of this.ctx.players.entries()){const x=(i-(n-1)/2)*2.45;box(this.field,2.28,.05,20,0xe2c595,x,.03,-4.4);for(let j=0;j<=7;j++)box(this.field,2.13,.06,.065,0xffffff,x,.07,4-j*2.65)
 const c=this.character(p.id,this.field,x,0,5.3);c.setFacing(Math.PI);c.root.scale.setScalar(.76);const plane=new THREE.Group();this.field.add(plane);ball(plane,.48,p.hex,0,.2,0);box(plane,1.48,.12,.53,p.hex,0,.15,0);box(plane,.55,.12,.32,0xeff6ff,0,.18,.59);const rotor=mesh(plane,new THREE.BoxGeometry(1.26,.085,.19),mat(0x34465c),0,.55,0);cylinder(plane,.09,.25,0x475569,0,.42,0);const meter=box(this.field,.25,.15,1.7,p.hex,x-.83,.13,5.65);this.rigs.set(p.id,{plane,rotor,meter})}this.camPos.set(0,Math.max(13.5,w*.75),20);this.camLook.set(0,0,-4)}
 protected play(i:PlayerInput){if(i.inputType==='press'&&this.logic.press(i.playerId,i.inputData?.id,this.now)){this.ctx.audio.tick();this.prompt(i.playerId,'雙鍵配對蓄力',this.logic.players[i.playerId].pairs+' 組')}}
 protected simulate(_dt:number,now:number){if(now>=this.logic.windupSeconds&&now<this.logic.windupSeconds+.05)this.ctx.sendToPlayers({prompt:'飛行中！',locked:true})}
 private contrailAt=new Map<string,number>()
 protected renderGame(_dt:number,now:number){for(const [id,r] of this.rigs){const c=this.chars.get(id)!,d=this.logic.travel(id,now),h=this.logic.height(id,now),p=this.logic.players[id];r.plane.position.set(c.root.position.x,.08+h,4-d*.265);r.rotor.rotation.y=now*(now<this.logic.windupSeconds?Math.min(26,1+p.pairs):h>.05?30:2);r.plane.rotation.x=h>.05?.12*Math.sin(now*2):0;if(this.started&&now>=this.logic.windupSeconds&&h>.15&&now-(this.contrailAt.get(id)??-Infinity)>.24){this.contrailAt.set(id,now);const v=r.plane.getWorldPosition(new THREE.Vector3());this.particles.spawnDust(v.x,v.y,v.z+.6,2)}r.meter.scale.z=Math.max(.02,this.logic.distance(id)/70);c.setAnimation(now<this.logic.windupSeconds&&now-p.last<.18?'attack':now>=this.logic.windupSeconds?'idle':'idle')}
 this.engine.canvas.dataset.previewWind=JSON.stringify({now,players:this.ctx.players.map(p=>this.logic.players[p.id])})}
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(Object.entries(this.scores()).map(([id,v])=>[id,v.toFixed(2)+' m']))}
 protected disconnect(id:string){this.logic.clear(id)}
 protected reconnect(id:string){this.prompt(id,this.now<this.logic.windupSeconds?'雙鍵配對上發條':'飛行中',undefined,this.now>=this.logic.windupSeconds)}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,this.now<this.logic.windupSeconds?'蓄力 '+Math.max(0,this.logic.windupSeconds-this.now).toFixed(1)+' 秒':'機械飛行器滑翔中')}
}
export default defineGame({gameId:'146-windup-flight',thumbnail:'🛩️',instructions:({windupSeconds})=>['快速按下兩鍵，每組須在0.18秒內配對；重複單鍵無效。',(windupSeconds?windupSeconds+' 秒後放飛':'蓄力時間到就放飛')+'機械玩具，蓄力越多飛越遠。','落地距離最遠者勝，最高70m。'],controller:{type:'multi-button',buttons:[{id:'a',label:'左發條',color:'#2563eb'},{id:'b',label:'右發條',color:'#db2777'}]},scoring:{unit:'m'},create:ctx=>new Game(ctx)})
