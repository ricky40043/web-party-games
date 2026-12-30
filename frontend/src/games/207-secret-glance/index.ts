import { duelLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"五向心理猜拳","五向選擇｜音樂停時同步揭曉")}
 private seats=new Map<string,THREE.Group>();private lamps:THREE.Mesh[]=[]
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.rounds);this.arena(19,12,0x514777);for(const x of [-8.8,8.8]){box(this.field,.4,5,.4,0xc5a669,x,2.5,-4.9);for(let i=0;i<5;i++)ball(this.field,.19,0xffd36c,x,i*.9+.5,-4.5)}box(this.field,18,4.4,.2,0x655280,0,2.3,-5);for(let i=0;i<5;i++){const m=ball(this.field,.25,0x8f7fbc,(i-2)*1.05,4.15,-4.65);this.lamps.push(m)}
 for(const id of this.logic.ids){const s=new THREE.Group();this.field.add(s);const solo=id===this.logic.solo,i=this.logic.crew.indexOf(id);s.position.set(solo?0:(i-(this.logic.crew.length-1)/2)*2.35,solo?1.0:0,solo?-2.4:2.2);cylinder(s,.96,.32,solo?0xe6b86e:0x84a6c6,0,.16,0);this.character(id,s,0,.35,0).root.scale.setScalar(1.13);this.seats.set(id,s)}this.camPos.set(0,10,24);this.camLook.set(0,1.6,0)}
 private dir(id:string){const p=this.logic.players[id];return Math.hypot(p.dx,p.dz)<.25?4:Math.abs(p.dx)>Math.abs(p.dz)?p.dx>0?1:3:p.dz>0?2:0}
 protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id],c=this.chars.get(id)!;const d=this.logic.revealed?this.logic.choices[id]:4;c.root.rotation.set(d===0?-.34:d===2?.34:0,d===1?.78:d===3?-.78:0,0);c.root.scale.setScalar(p.out?Math.max(.5,1.13-(now-p.hit)*1.1):1.13);c.setAnimation(p.out?'hit':this.logic.revealed?'attack':'idle');if(p.out&&now-p.hit<.15){const s=this.seats.get(id)!;this.spark(id,s.position.x,s.position.y+1.4,s.position.z,0xff8787,5)}}this.lamps.forEach((m,i)=>{(m.material as THREE.MeshStandardMaterial).color.setHex(i<=this.logic.round?0xffd66b:0x8f7fbc)});this.snapshot(now,{solo:this.logic.solo,round:this.logic.round,revealed:this.logic.revealed,choices:this.logic.revealed?this.logic.choices:{}})}
 protected status(id:string){return this.logic.players[id].out?'已淘汰':this.logic.revealed?'方向已揭曉':(id===this.logic.solo?'選擇方向｜讓對手猜中':'避免與單人同向')+'｜放開為正面'}
 protected visual(id:string){const d=this.logic.revealed?this.logic.choices[id]:this.dir(id);return {kind:'grid' as const,title:this.logic.revealed?'本輪揭曉':'你的方向（尚未公開）',rows:3,cols:3,cells:[-1,0,-1,3,4,1,-1,2,-1].map(i=>({text:i<0?'':['↑','→','↓','←','●'][i],selected:i===d,muted:i<0}))}}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'第 '+(this.logic.round+1)+'/'+this.logic.rounds+' 輪　｜　'+(this.logic.revealed?'揭曉！':'秘密選方向'))}
 protected details() { return duelLabels(this.logic, '單人', '隊伍') }
 protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"207-secret-glance",thumbnail:"👀",instructions:({rounds})=>["單人選方向；其他人選與單人不同的方向。","上、右、下、左及正面共五種。放開搖桿是正面；選擇過程不公開。",(rounds?"共 "+rounds+" 輪，":"每輪")+"與單人同向的隊員淘汰，至少一人存活則隊伍勝。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
