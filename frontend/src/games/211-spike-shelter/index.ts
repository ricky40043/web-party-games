import { duelLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"四向機關避難","單人選方向發動機關｜躲到掩體後")}
 private rods:THREE.Group[][]=[];private warnings:THREE.Mesh[][]=[]
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.telegraphMs ?? 550) / 1000);this.arena(13.2,13.2,0x67788e);for(let i=0;i<4;i++)for(let j=0;j<4;j++)box(this.field,2.95,.035,2.95,(i+j)%2?0x8190a1:0x748598,(j-1.5)*3,.02,(i-1.5)*3);for(const q of this.logic.shields){box(this.field,1.5,1.85,1.5,0x39495d,q.x,.925,q.z);box(this.field,1.58,.14,1.58,0xc7aa70,q.x,1.88,q.z)}for(let d=0;d<4;d++){const rr:THREE.Group[]=[],ww:THREE.Mesh[]=[];const h=d===1||d===3,sign=d===1||d===2?1:-1;for(const lane of this.logic.lanes){const g=new THREE.Group();this.field.add(g);g.position.set(h?-sign*6:lane,.47,h?lane:-sign*6);g.rotation.y=h?(sign>0?Math.PI/2:-Math.PI/2):sign>0?0:Math.PI;box(g,.6,.65,1,0xa7bac9,0,0,.5);const tip=mesh(g,new THREE.ConeGeometry(.42,.56,6),mat(0xf3b86d),0,0,1.12);tip.rotation.x=Math.PI/2;rr.push(g);const l=this.logic.length(d,lane),m=box(this.field,h?l:.99,.027,h?.99:l,0xffce65,h?(-sign*6+sign*l/2):lane,.062,h?lane:(-sign*6+sign*l/2));ww.push(m);box(this.field,.92,.92,.92,0x3d4e63,g.position.x,.43,g.position.z)}this.rods.push(rr);this.warnings.push(ww)}box(this.field,3,.45,1.3,0x455b76,0,.05,7.5);this.characters(.73);this.camPos.set(0,21,24);this.camLook.set(0,.4,.3)}
 protected renderGame(_dt:number,now:number){const a=this.logic.attack;for(let d=0;d<4;d++)for(let i=0;i<4;i++){const g=this.rods[d][i],m=this.warnings[d][i],active=!!a&&a.dir===d&&now>=a.start&&now<=a.end;g.visible=active&&now>=a!.at;m.visible=active;const f=active?Math.max(0,Math.min(1,(now-a!.at)/.25)):0;g.scale.z=Math.max(.05,this.logic.length(d,this.logic.lanes[i])*f/1.4);m.scale.y=1}for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,id===this.logic.solo?.3:.08,p.z,now)}this.snapshot(now,{solo:this.logic.solo,shields:this.logic.shields,attack:this.logic.attack,lanes:this.logic.lanes})}
 protected status(id:string){return id===this.logic.solo?'選方向｜按觸發機關':this.logic.players[id].out?'已淘汰':'避開黃色光帶｜掩體後方安全'}
 protected visual(id:string){if(id!==this.logic.solo)return null;const p=this.logic.players[id],dir=Math.hypot(p.dx,p.dz)<.25?4:Math.abs(p.dx)>Math.abs(p.dz)?p.dx>0?1:3:p.dz>0?2:0;return {kind:'grid' as const,title:'機關方向',rows:3,cols:3,cells:[-1,0,-1,3,4,1,-1,2,-1].map(i=>({text:i<0?'':['↑','→','↓','←','●'][i],selected:i===dir,muted:i<0}))}}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'四向機關｜剩餘逃生者 '+this.logic.crew.filter(id=>!this.logic.players[id].out).length,27)}
 protected details() { return duelLabels(this.logic, '機關手', '逃生隊') }
 protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"211-spike-shelter",thumbnail:"⚙️",instructions:["機關手以搖桿選擇四個方向，按鍵發射該方向的四根伸縮柱。","逃生隊利用預警光帶閃避；方形掩體能截斷柱的行進路徑。","20秒內所有逃生者淘汰則機關手勝，否則逃生隊勝。"],controller:{"type":"joystick","actionButton":"觸發機關"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
