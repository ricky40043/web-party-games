import { PhoneVisualSync, type PhoneVisual } from '@/sdk/phone-visual'
import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball} from '@/sdk/expansion-round'
import {Logic} from './logic'
const BASE=[[-.62,.52],[.62,.52],[0,0],[-.45,-.54],[.45,-.54]]
class Game extends ExpansionRound{
 private phoneVisual?:PhoneVisualSync
 private syncPhoneVisual(now:number,targets?:string[]){if(!this.started)return;(this.phoneVisual??=new PhoneVisualSync(this.ctx,.4)).update(now,id=>{const p=this.logic.players[id];return p?{kind:'face',title:'範例與目前表情',target:this.logic.target,parts:p.parts.map(v=>({x:Math.round(v.x*100)/100,y:Math.round(v.y*100)/100})),selected:p.selected} satisfies PhoneVisual:null},targets)}
 protected reconnect(id:string){this.syncPhoneVisual(this.now,[id])}
 private logic!:Logic;private rigs=new Map<string,{parts:THREE.Mesh[];cursor:THREE.Mesh}>()
 constructor(ctx:GameContext){super(ctx,'搞怪表情複製賽','比對範例｜選取部位並拉動')}
 private head(root:THREE.Group,x:number,y:number,z:number,scale:number){const g=new THREE.Group();root.add(g);g.position.set(x,y,z);g.scale.setScalar(scale);box(g,2.9,2.55,.65,0x71a9bd);for(const u of [-1.52,1.52])box(g,.24,.86,.5,0xf0c46e,u,0,0);const parts=BASE.map((p,i)=>{const m=ball(g,i<2?.24:i===2?.29:.18,i<2?0x233047:i===2?0xf6b55d:0xca466a,p[0],p[1],.46);if(i<2)ball(m,.075,0xffffff,0,.06,.2);return m});return {g,parts}}
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.featureSpeedPercent);for(const {p,group} of this.stationGrid(5.6,6.8)){const sample=this.head(group,0,3.9,-1.65,.64);sample.parts.forEach((m,i)=>m.position.set(BASE[i][0]+this.logic.target[i].x,BASE[i][1]+this.logic.target[i].y,.46));const actual=this.head(group,0,1.7,-.65,1);const cursor=box(actual.g,.66,.66,.08,p.hex,0,0,.83);(cursor.material as THREE.MeshStandardMaterial).wireframe=true;const c=this.character(p.id,group,1.8,0,1.8);c.root.scale.setScalar(.62);this.rigs.set(p.id,{parts:actual.parts,cursor})}this.cameraForStations()}
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.axis(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y));if(i.inputType==='press'&&this.logic.press(i.playerId,this.now))this.ctx.audio.tick()}
 protected simulate(dt:number,now:number){this.logic.step(dt,now);this.syncPhoneVisual(now)}
 protected disconnect(id:string){this.logic.axis(id,0,0)}
 protected renderGame(_dt:number,_now:number){for(const [id,r] of this.rigs){const p=this.logic.players[id];r.parts.forEach((m,i)=>m.position.set(BASE[i][0]+p.parts[i].x,BASE[i][1]+p.parts[i].y,.46));const m=r.parts[p.selected];r.cursor.position.set(m.position.x,m.position.y,.83)}this.engine.canvas.dataset.previewFace=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),target:this.logic.target})}
 protected scores(){return this.logic.scores()}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'上方範例｜下方你的表情',960,126,28,'#fef08a')}
}
export default defineGame({gameId:"157-face-match",thumbnail:"🤪",instructions:["比對每個場地上方的範例表情。","按動作鍵依序選擇左眼、右眼、鼻子、左嘴角、右嘴角；搖桿拉動選定部位。","30秒以位置誤差計算相似度，最高100分。"],controller:{"type":"joystick","actionButton":"換部位"},scoring:{unit:"相似度"},create:ctx=>new Game(ctx)})
