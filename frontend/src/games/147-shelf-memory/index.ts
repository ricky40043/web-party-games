import { PhoneVisualSync, type PhoneVisual } from '@/sdk/phone-visual'
import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,mesh,mat,cylinder} from '@/sdk/expansion-round'
import {MemoryLogic} from './logic'
const COLORS=[0xf87171,0x60a5fa,0xfacc15,0x4ade80,0xc084fc,0xfb923c,0x22d3ee,0xf472b6,0xa3a3a3,0xffffff]
const NAMES=['紅球','藍盒','黃錐','綠柱','紫環','橙星','青球','粉盒','灰錐','白柱']
const pos=(i:number)=>({x:(i%5-2)*.86,y:i<5?3.35:i<10?2.18:.64,z:-1.5})
class Game extends ExpansionRound{
 private phoneVisual?:PhoneVisualSync
 private wasMemory=true
 private syncPhoneVisual(now:number,targets?:string[]){if(!this.started)return;const memory=now<this.logic.memorySeconds;if(memory!==this.wasMemory){this.wasMemory=memory;targets=this.ctx.players.map(p=>p.id)};(this.phoneVisual??=new PhoneVisualSync(this.ctx)).update(now,id=>this.buildPhoneVisual(id,now),targets)}
 private buildPhoneVisual(id:string,now:number):PhoneVisual|null{const p=this.logic.players[id];if(!p)return null;const show=now<this.logic.memorySeconds;if(!show&&p.curtained)return {kind:'text',text:'遮簾已關',title:'再按遮簾開啟'};const arr=show?[...this.logic.target,...Array<number|null>(5).fill(null)]:[...p.board,...p.loose];const shapes=['●','■','▲','▮','◉','◆','●','■','▲','▮'];return {kind:'grid',title:show?'記憶階段':p.held===null?'抓放玩具':'手持 '+NAMES[p.held],rows:3,cols:5,cells:arr.map((v,i)=>({text:v===null?'':shapes[v],ink:v===null?undefined:'#'+COLORS[v].toString(16).padStart(6,'0'),selected:!show&&p.cursor===i}))}}
 protected reconnect(id:string){this.syncPhoneVisual(this.now,[id])}
 private logic!:MemoryLogic;private rigs=new Map<string,{objects:THREE.Group[];held:THREE.Group;cursor:THREE.Mesh;curtain:THREE.Mesh}>()
 constructor(ctx:GameContext){super(ctx,'玩具歸位記憶賽','先記住玩具位置｜把散落物放回去')}
 private toy(parent:THREE.Object3D,i:number){const g=new THREE.Group();parent.add(g);const c=COLORS[i];if(i===0||i===6)ball(g,.29,c);else if(i===1||i===7)box(g,.52,.52,.52,c);else if(i===2||i===8)mesh(g,new THREE.ConeGeometry(.31,.62,5),mat(c));else if(i===3||i===9)cylinder(g,.24,.62,c);else if(i===4)mesh(g,new THREE.TorusGeometry(.22,.1,8,18),mat(c));else mesh(g,new THREE.OctahedronGeometry(.35),mat(c));return g}
 protected setup(){this.logic=new MemoryLogic(this.ctx.players.map(p=>p.id),this.ctx.random, this.ctx.options?.memorySeconds);for(const {p,group} of this.stationGrid(5.4,5.7)){box(group,4.8,4,.28,0x916a48,0,2,-1.93);for(const y of [1.77,2.94,3.96])box(group,4.8,.12,1.2,0xc9a77e,0,y,-1.52);box(group,4.8,.12,1.15,0xc9a77e,0,.23,-1.52);for(let i=0;i<15;i++){const s=pos(i);box(group,.76,.69,.04,0x4b3b32,s.x,s.y,s.z-.3)}
 const objects=Array.from({length:10},(_,i)=>this.toy(group,i));const cursor=box(group,.8,.77,.06,0xffd23f);(cursor.material as THREE.MeshStandardMaterial).wireframe=true;const curtain=box(group,4.75,3.9,.13,p.hex,0,2,-.94);const c=this.character(p.id,group,0,0,1.4);c.root.scale.setScalar(.66);const held=new THREE.Group();c.root.add(held);held.position.set(0,1,.65);for(let i=0;i<10;i++)this.toy(held,i);this.rigs.set(p.id,{objects,cursor,curtain,held})}this.cameraForStations();// Tall shelves: look down over the front row so the back row stays in sight.
 if(this.ctx.players.length>4)this.camPos.set(0,20,21)}
 protected play(i:PlayerInput){if(i.inputType!=='press')return;const key=i.inputData?.id,id=i.playerId;if(key==='left')this.logic.move(id,-1,0,this.now);if(key==='right')this.logic.move(id,1,0,this.now);if(key==='up')this.logic.move(id,0,-1,this.now);if(key==='down')this.logic.move(id,0,1,this.now);if(key==='pick'&&this.logic.pick(id,this.now))this.ctx.audio.tick();if(key==='curtain')this.logic.curtain(id,this.now);const p=this.logic.players[id];this.prompt(id,p.curtained?'遮簾已關':p.held===null?'選擇位置':'手持 '+NAMES[p.held])}
 protected simulate(_dt:number,now:number){this.syncPhoneVisual(now)}
 protected renderGame(_dt:number,now:number){for(const [id,r] of this.rigs){const p=this.logic.players[id],show=now<this.logic.memorySeconds,arr=show?[...this.logic.target,...Array(5).fill(null)]:[...p.board,...p.loose];for(const [i,o] of r.objects.entries()){const k=arr.indexOf(i);o.visible=k>=0&&!p.curtained;if(k>=0){const s=pos(k);o.position.set(s.x,s.y,s.z)}}const s=pos(p.cursor);r.cursor.position.set(s.x,s.y,s.z+.36);r.cursor.visible=!show&&!p.curtained;r.curtain.visible=p.curtained&&!show;for(let i=0;i<r.held.children.length;i++)r.held.children[i].visible=p.held===i&&!p.curtained;this.chars.get(id)!.setAnimation(p.held!==null?'attack':'idle')}
 this.engine.canvas.dataset.previewMemory=JSON.stringify({target:this.logic.target,players:this.ctx.players.map(p=>this.logic.players[p.id]),now})}
 protected scores(){return this.logic.scores()}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,this.now<this.logic.memorySeconds?'記憶階段 '+Math.max(0,this.logic.memorySeconds-this.now).toFixed(1)+' 秒':'復原玩具｜抓放鍵切換手持／格子')}
}
export default defineGame({gameId:'147-shelf-memory',thumbnail:'🧸',instructions:({memorySeconds})=>['先記住10件不同顏色與形狀的玩具位置。',(memorySeconds?memorySeconds+' 秒後五件':'記憶時間到，五件')+'掉到下層，用方向鍵移動游標，抓放鍵拿起或放下。','可關簾防抄或再開啟修正，36秒結束，正確位置最多勝。'],controller:{type:'multi-button',columns:3,buttons:[{id:'left',label:'左'},{id:'up',label:'上'},{id:'right',label:'右'},{id:'pick',label:'抓放'},{id:'down',label:'下'},{id:'curtain',label:'遮簾'}]},scoring:{unit:'正確格'},create:ctx=>new Game(ctx)})
