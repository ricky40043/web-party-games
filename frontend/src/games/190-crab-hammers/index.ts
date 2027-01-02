import { duelLabels } from '../result-labels'
import * as THREE from 'three'
import { defineGame,draw,type GameContext } from '@/sdk'
import { box,ball,cylinder } from '@/sdk/expansion-round'
import { BatchStage } from '@/sdk/batch-176-stage'
import { Logic } from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"雙槌機械蟹攻防","守方左右閃避｜攻方分工控制雙槌")}
 private crab=new THREE.Group();private arms:THREE.Group[]=[];private warnings:THREE.Mesh[]=[]
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.windupMs ?? 550) / 1000);this.arena(16,12,0x259ab0);for(let i=0;i<18;i++)box(this.field,.82,.22,2.6,0xc79660,(i-8.5)*.73,.14,2);for(const x of [-6.4,6.4]){box(this.field,.25,1.25,.25,0x9c704c,x,.65,2);ball(this.field,.18,0xf6d197,x,1.38,2)}this.field.add(this.crab);this.crab.position.z=-1.7;const body=ball(this.crab,1.2,0xf47d64,0,.95,0);body.scale.set(1.65,.72,.9);for(const x of [-.55,.55]){cylinder(this.crab,.10,.6,0xed9a68,x,1.62,.2);ball(this.crab,.23,0xf9f5e8,x,1.92,.2);ball(this.crab,.09,0x25354a,x,1.93,.39)}
 for(const s of [-1,1]){for(let j=0;j<3;j++)box(this.crab,.85,.17,.24,0xdb634c,s*(1.18+j*.18),.2,-.65+j*.62).rotation.z=s*.22;const arm=new THREE.Group();this.crab.add(arm);arm.position.set(s*1.3,1.2,.15);box(arm,.25,.28,2.9,0x8b99ae,0,0,1.2);box(arm,1.45,.72,.95,0x53657d,0,0,2.55);this.arms.push(arm);const w=cylinder(this.field,.85,.04,0xffc24a,0,.29,2);w.visible=false;this.warnings.push(w)}this.characters(.73);this.camPos.set(0,13,22);this.camLook.set(0,1.3,0)}
 protected renderGame(_dt:number,now:number){this.crab.position.x=this.logic.crabX;this.arms.forEach((a,i)=>{const hit=this.logic.pending.find(q=>q.side===i),age=hit?hit.at-now:0;a.rotation.x=hit?-.15-Math.max(0,age)*1.5:0;const w=this.warnings[i];w.visible=!!hit;if(hit){w.position.x=hit.x;w.scale.setScalar(.9+.12*Math.sin(now*18))}});for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,id===this.logic.solo?.27:1.55,p.z,now)}this.snapshot(now,{solo:this.logic.solo,crew:this.logic.crew,crabX:this.logic.crabX,pending:this.logic.pending})}
 protected status(id:string){if(id===this.logic.solo)return '守方｜左右閃避';const i=this.logic.crew.indexOf(id);return (i===0?'攻方｜移動機械蟹':'攻方')+(this.logic.hammer(id)>=0?'｜'+(this.logic.crew.length===1?'搖桿左右選槌':this.logic.hammer(id)===0?'左槌':'右槌'):'')}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'守方：黃色落點預警｜攻方：移動＋分工槌擊',27)}
 protected details() { return duelLabels(this.logic, '守方', '攻方') }
 protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"190-crab-hammers",thumbnail:"🦀",instructions:["單人沿碼頭左右移動，躲開機械蟹的左右槌。","攻方手機會顯示移動或槌擊職責；槌擊有落點預警及冷卻。","任一槌命中守方即攻方獲勝；30秒內閃過所有攻擊則守方勝。"],controller:{"type":"joystick","actionButton":"揮槌"},scoring:{unit:"分"},create:ctx=>new Game(ctx)})
