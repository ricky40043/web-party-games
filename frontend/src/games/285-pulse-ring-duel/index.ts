import { survivalLabel } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {ball,cylinder,mesh} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"重踏光環三命戰","按鍵跳躍，空中再按重踏釋出光環。")}
private pads=new Map<string,{lights:THREE.Mesh[];base:THREE.Mesh}>();private rings:THREE.Mesh[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.startingHealth);this.arena(14,14,0x4d657f);for(const id of this.logic.ids){const p=this.logic.players[id],base=cylinder(this.field,.9,.35,0x8099ac,p.x,.1,p.z);cylinder(this.field,.8,.06,0xa5c8ce,p.x,.31,p.z);const lights=[];for(let j=0;j<3;j++)lights.push(ball(this.field,.1,0x8de0b5,p.x+(j-1)*.23,.44,p.z+.67));this.pads.set(id,{lights,base});this.character(id).root.scale.setScalar(.76)}for(let j=0;j<100;j++){const m=mesh(this.field,new THREE.TorusGeometry(1,.045,6,48),new THREE.MeshBasicMaterial({color:0xf2d287,transparent:true,opacity:.85}));m.rotation.x=Math.PI/2;m.userData.cameraDecor=true;this.rings.push(m)}this.camPos.set(0,20,23);this.camLook.set(0,.5,0)}
protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id],r=this.pads.get(id)!,h=this.logic.height(id,now);this.actor(id,p.x,.36+h,p.z,now);if(h>.1&&!p.out)this.chars.get(id)!.setAnimation('jump');r.lights.forEach((m,i)=>m.visible=i<p.hp);(r.base.material as THREE.MeshStandardMaterial).color.setHex(now<this.logic.stun[id]?0xe39589:0x8099ac)}this.rings.forEach((m,i)=>{const q=this.logic.waves[i];if(this.started&&q&&!m.visible)this.particles.spawnSparks(q.x,.65,q.z,0x9de9f6,8);m.visible=!!q;if(q){m.position.set(q.x,.58,q.z);m.scale.setScalar(Math.max(.05,q.radius));(m.material as THREE.MeshBasicMaterial).color.set(this.ctx.player(q.id)?.hex??'#f2d287')}});this.snapshot(now,{waves:this.logic.waves,jump:this.logic.jump,stun:this.logic.stun})}
 protected details() {
  return Object.fromEntries(Object.entries(this.logic.players).map(([id, p]) => [id, p.out ? survivalLabel(Math.max(0, p.hit)) : `剩 ${p.hp} 命`]))
 }
protected status(id:string){return this.logic.players[id].out?'已淘汰':'剩 '+this.logic.players[id].hp+' 命｜跳躍後再次按鍵發波'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'固定台座｜跳躲光環｜高處重踏波速快｜生命用完即淘汰')}

}
export default defineGame({gameId:"285-pulse-ring-duel",thumbnail:"💫",instructions: ({ startingHealth }) => [
    '按一下跳起來，空中再按就重踏發出光環。跳越高，光環越快。',
    startingHealth ? `每人 ${startingHealth} 條命。跳過光環，沒命就淘汰。` : '跳過對手的光環，沒命就淘汰。',
    '最後留下的人贏。時間到，剩下的命最多的人贏！',
  ],controller:{"type":"joystick","actionButton":"跳／重踏"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
