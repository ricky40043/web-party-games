import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"沙灘三觸排球","移動到球的落點附近按接球。")}
private volley!:THREE.Group;private landing!:THREE.Mesh;private marker=new Map<string,THREE.Mesh>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.winPoints);this.arena(14,14,0xe1c798);box(this.field,9.7,.08,9.8,0xf0d9ac,0,.02,0);for(const x of [-4.8,4.8]){box(this.field,.07,.03,9.6,0xf8f0de,x,.08,0);cylinder(this.field,.1,2.6,0x7894ae,x,1.3,0)}for(const z of [-4.8,4.8])box(this.field,9.6,.03,.07,0xf8f0de,0,.08,z);for(let i=0;i<25;i++)box(this.field,.025,1.65,.025,0xf4eee0,(i-12)*.39,1.72,0);for(let i=0;i<6;i++)box(this.field,9.6,.026,.025,0xf4eee0,0,.9+i*.32,0);box(this.field,9.7,.12,.08,0x7895ad,0,2.6,0);this.volley=new THREE.Group();this.field.add(this.volley);ball(this.volley,.32,0xf8ebcc);for(let j=0;j<3;j++){const m=mesh(this.volley,new THREE.TorusGeometry(.314,.025,6,24),mat(j%2?0x81badb:0xe7a571));m.rotation.set(j*Math.PI/3,j*Math.PI/4,0)}this.landing=mesh(this.field,new THREE.TorusGeometry(.64,.05,6,32),mat(0xe3a65f));this.landing.rotation.x=Math.PI/2;this.characters(.8);for(const id of this.logic.ids){const m=mesh(this.field,new THREE.TorusGeometry(.44,.045,6,24),mat(this.logic.teamOf[id]===0?0xe58b80:0x78b8dc));m.rotation.x=Math.PI/2;this.marker.set(id,m)}this.camPos.set(0,19,23);this.camLook.set(0,.5,0)}
private pointFx=[0,0]
 protected renderGame(_dt:number,now:number){for(let s=0;s<2;s++){if(this.started&&this.logic.points[s]>this.pointFx[s]){const v=this.volley.getWorldPosition(new THREE.Vector3());this.particles.spawnConfetti(v.x,v.y+.5,v.z,20)}this.pointFx[s]=this.logic.points[s]}const b=this.logic.ball,t=Math.max(0,Math.min(1,(now-b.start)/(b.end-b.start)));this.volley.position.set(b.x,.45+Math.sin(t*Math.PI)*4.4,b.z);this.volley.rotation.set(now*3,now*2,0);this.landing.position.set(b.toX,.1,b.toZ);for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,.08+(now-p.last<.25?Math.sin(Math.max(0,now-p.last)/.25*Math.PI)*.55:0),p.z,now);this.marker.get(id)!.position.set(p.x,.09,p.z)}this.snapshot(now,{ball:b,points:this.logic.points,touches:this.logic.touches,teamOf:this.logic.teamOf,serveAt:this.logic.serveAt})}
protected status(id:string){return '本隊 '+this.logic.touches[this.logic.teamOf[id]]+'/3觸｜靠近落點接球，朝對方場地推就能扣球'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'紅 '+this.logic.points[0]+' ： '+this.logic.points[1]+' 藍｜三觸內回擊｜先到 '+this.logic.winPoints+' 分',29)}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"269-three-touch-volley",thumbnail:"🏐",instructions:["移動到球的落點附近按接球。","可托給隊友，朝對方場地推或第三次接球就打回去。","球落地失分，先達指定分數的隊伍獲勝。"],controller:{"type":"joystick","actionButton":"接球／扣球"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
