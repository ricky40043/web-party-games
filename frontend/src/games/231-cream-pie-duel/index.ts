import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"奶油飛派攻防","靠近自己隊伍後方餐桌補派。")}
private pies:THREE.Mesh[]=[];private trays=new Map<string,THREE.Group>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.ammoCapacity);this.arena(14,14,0xe4c5a0);for(let s=0;s<2;s++){const x=s===0?-5.4:5.4;box(this.field,1.25,.75,10,0x92745b,x,.37,0);box(this.field,1.32,.12,10.1,0xf5eee2,x,.81,0);for(let j=0;j<8;j++){cylinder(this.field,.34,.09,0xc69362,x,.92,(j-3.5)*1.1);cylinder(this.field,.3,.11,0xfff4d7,x,1,(j-3.5)*1.1)}}box(this.field,.1,.03,12,0xf8e7d0,0,.04,0);for(const x of [-3,3])box(this.field,4.6,.025,11.2,x<0?0xd6a2a0:0xa2c1d8,x,.02,0);for(const id of this.logic.ids){const c=this.character(id);c.root.scale.setScalar(.78);const g=new THREE.Group();c.root.add(g);c.hold(g,{aimed:true,fist:.3,grip:new THREE.Vector3(0,-.07,0)});for(let j=0;j<this.logic.ammoCapacity;j++){const m=cylinder(g,.21,.09,0xffead0,0,j*.13,0);m.rotation.x=.08}this.trays.set(id,g)}for(let j=0;j<32;j++)this.pies.push(cylinder(this.field,.22,.095,0xffedca));this.camPos.set(0,20,23);this.camLook.set(0,.35,0)}
protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,.04,p.z,now);this.trays.get(id)!.children.forEach((m,i)=>m.visible=i<p.ammo);if(now-p.hit<.15)this.spark(id,p.x,.85,p.z,0xffedd3,12)}this.pies.forEach((m,i)=>{const q=this.logic.shots[i];m.visible=!!q;if(q){m.position.set(q.x,.85+Math.sin(Math.min(1,q.age)*Math.PI)*.48,q.z);m.rotation.set(.2,now*6,.4)}});this.snapshot(now,{teamOf:this.logic.teamOf,shots:this.logic.shots})}
protected status(id:string){return '剩 '+this.logic.players[id].ammo+' 個派｜返回桌旁補給'}
protected extraHud(g:CanvasRenderingContext2D){const v=this.logic.members.map(m=>m.reduce((n,id)=>n+this.logic.players[id].score,0)/m.length);draw.statusLine(g,'紅隊 '+v[0].toFixed(1)+'｜藍隊 '+v[1].toFixed(1))}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"231-cream-pie-duel",thumbnail:"🥧",instructions: ({ ammoCapacity }) => ["靠近自己隊伍後方餐桌補派"+(ammoCapacity ? `，最多帶 ${ammoCapacity} 個。` : "。"),"移動決定方向，按鍵投擲奶油派。","命中對手得分，30秒比較隊伍平均分。"],controller:{"type":"joystick","actionButton":"丟派"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
