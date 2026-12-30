import { PhoneVisualSync, type PhoneVisual } from '@/sdk/phone-visual'
import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {XrayLogic,type BoxKind} from './logic'
const NAMES:Record<BoxKind,string>={coin:'金幣 +1',bag:'錢袋 +5',glove:'拳套陷阱',bomb:'炸彈陷阱',empty:'空箱'}
const COLORS:Record<BoxKind,number>={coin:0xfbbf24,bag:0xeab308,glove:0xf87171,bomb:0x334155,empty:0x94a3b8}
class Game extends ExpansionRound{
 private phoneVisual?:PhoneVisualSync
 private syncPhoneVisual(now:number,targets?:string[]){if(!this.started)return;(this.phoneVisual??=new PhoneVisualSync(this.ctx)).update(now,()=>{const i=this.logic.current(now),k=this.logic.peek(now);return {kind:'text',title:'X 光：三箱後（第 '+(i+4)+' 箱）',text:k?NAMES[k]:'掃描結束'} satisfies PhoneVisual},targets)}
 protected reconnect(id:string){this.syncPhoneVisual(this.now,[id])}
 private logic!:XrayLogic;private rigs=new Map<string,{belt:THREE.Group[];scan:Record<BoxKind,THREE.Group>;lamp:THREE.Mesh}>()
 constructor(ctx:GameContext){super(ctx,'X 光開箱淘金','記住三箱前的X光提示｜有錢才開箱')}
 private symbol(root:THREE.Object3D,k:BoxKind){const g=new THREE.Group();root.add(g);if(k==='coin'){const m=cylinder(g,.32,.12,COLORS[k]);m.rotation.x=Math.PI/2}else if(k==='bag'){ball(g,.34,COLORS[k]);cylinder(g,.14,.18,0x9a6d28,0,.3,0)}else if(k==='glove'){ball(g,.3,COLORS[k]);box(g,.34,.18,.32,0xf87171,0,-.27,0)}else if(k==='bomb'){ball(g,.32,COLORS[k]);cylinder(g,.06,.28,0xf97316,0,.39,0)}else mesh(g,new THREE.RingGeometry(.22,.29,20),mat(COLORS[k]));return g}
 protected setup(){this.logic=new XrayLogic(this.ctx.players.map(p=>p.id),this.ctx.random, (this.ctx.options?.boxIntervalMs ?? 1500) / 1000);for(const {p,group} of this.stationGrid(5.1,8)){box(group,2.5,.6,7.1,0x42526a,0,.29,-.2);for(let z=-3.5;z<3.3;z+=.55)box(group,2.35,.065,.14,0x8096ab,0,.62,z);const arch=new THREE.Group();group.add(arch);arch.position.z=-2.6;box(arch,2.65,.25,.8,0x4c9ca4,0,2.05,0);for(const x of [-1.18,1.18])box(arch,.24,1.4,.8,0x4c9ca4,x,1.25,0)
 box(group,1.45,1.05,.12,0x153946,1.85,1.55,-1.8);const scan={} as Record<BoxKind,THREE.Group>;for(const k of Object.keys(NAMES) as BoxKind[]){const g=this.symbol(group,k);g.position.set(1.85,1.55,-1.66);scan[k]=g}
 const belt=Array.from({length:4},()=>{const g=new THREE.Group();group.add(g);box(g,1.06,.7,.84,0xcb9b67,0,.35,0);box(g,.11,.715,.86,0xe7c9a4,0,.35,0);return g});const lamp=ball(group,.16,0x86efac,1.52,.95,2.55);const c=this.character(p.id,group,0,0,3.45);c.root.scale.setScalar(.7);c.setFacing(Math.PI);this.rigs.set(p.id,{belt,scan,lamp})}this.cameraForStations()}
 protected play(i:PlayerInput){if(i.inputType!=='press')return;const result=this.logic.open(i.playerId,this.now);if(result){this.ctx.audio[result==='coin'||result==='bag'?'success':result==='empty'?'tick':'fail']();this.prompt(i.playerId,NAMES[result],this.logic.players[i.playerId].score+' 分')}}
 protected simulate(_dt:number,now:number){this.syncPhoneVisual(now)}
 protected renderGame(_dt:number,now:number){const i=this.logic.current(now),f=now/this.logic.boxIntervalMs-i,k=this.logic.peek(now);for(const [id,r] of this.rigs){const p=this.logic.players[id];for(const kind of Object.keys(r.scan) as BoxKind[])r.scan[kind].visible=kind===k;r.belt.forEach((g,j)=>{g.position.set(0,.64,2.35-(j-f)*1.65);g.visible=i+j<this.logic.boxes.length&&!(j===0&&p.opened===i)});(r.lamp.material as THREE.MeshStandardMaterial).color.setHex(i<=p.blockedThrough?0xef4444:p.opened===i?0x64748b:0x86efac);this.chars.get(id)!.setAnimation(i<=p.blockedThrough?'hit':p.opened===i?'attack':'idle')}
 this.engine.canvas.dataset.previewXray=JSON.stringify({current:i,peek:k,players:this.ctx.players.map(p=>this.logic.players[p.id]),now})}
 protected scores(){return this.logic.scores()}
 /** 本局時間內會到達的箱數；換箱較快時，箱子送完就結束。 */
 private get total(){return Math.min(this.logic.boxes.length,Math.ceil(this.ctx.duration/this.logic.boxIntervalMs))}
 protected isOver(){return this.logic.current(this.now)>=this.logic.boxes.length||super.isOver()}
 protected extraHud(g:CanvasRenderingContext2D){const i=this.logic.current(this.now);draw.statusLine(g,'第 '+Math.min(this.total,i+1)+' / '+this.total+' 箱｜透視前三箱後的內容',28,i<3?'起始提示：'+this.logic.boxes.slice(i,3).map(v=>NAMES[v]).join(' ／ '):'')}
}
export default defineGame({gameId:'152-xray-boxes',thumbnail:'📦',instructions:['X 光顯示三箱後的物品，記住順序。','箱子到達時按一次開箱：金幣1分、錢袋5分、空箱0分。','拳套暈一箱、炸彈暈兩箱，30秒最高分勝。'],controller:{type:'single-button',label:'開箱！'},scoring:{unit:'金幣'},create:ctx=>new Game(ctx)})
