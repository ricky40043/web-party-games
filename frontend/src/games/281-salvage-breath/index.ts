import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"深海搬箱換氣","下潛接近海底寶箱，按鍵短暫加速。")}
private chests:THREE.Group[]=[];private fish:THREE.Group[]=[];private bubbles:THREE.Mesh[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.airSeconds);box(this.field,12,.3,2,0x86c0cf,0,-.2,0);box(this.field,12,.08,10,0x78b8d1,0,-.35,0);box(this.field,12,.75,.45,0xd3bc90,0,.3,5);const boat=new THREE.Group();this.field.add(boat);boat.position.set(0,.05,-5);box(boat,5,.48,1.4,0xa98b62,0,.4,0);box(boat,3.6,.25,1.05,0xe4c69c,0,.75,0);cylinder(boat,.075,1.65,0x8b755b,0,1.6,0);mesh(boat,new THREE.ConeGeometry(.8,1.25,3),mat(0xe8e1cf),.4,1.7,0).rotation.z=Math.PI/2;for(const q of this.logic.chests){const g=new THREE.Group();this.field.add(g);const w=.36+q.value*.045;box(g,w*1.6,.3,w,0x99734e,0,.2,0);box(g,w*1.62,.16,w*1.05,0xbc9663,0,.42,0);for(const x of [-w*.5,w*.5])box(g,.06,.45,w*1.1,0xe7bf72,x,.3,0);this.chests.push(g)}for(let i=0;i<3;i++){const g=new THREE.Group();this.field.add(g);const b=ball(g,.45,0x718da9);b.scale.set(1.5,.8,.8);mesh(g,new THREE.ConeGeometry(.29,.55,3),mat(0xa5c2d1),-.67,0,0).rotation.z=Math.PI/2;ball(g,.06,0xf1e7cb,.43,.12,.3);this.fish.push(g)}for(let i=0;i<28;i++)this.bubbles.push(ball(this.field,.06,0xb9e0e8));this.characters(.75);this.camPos.set(0,18,21);this.camLook.set(0,.35,0)}
protected renderGame(_dt:number,now:number){this.chests.forEach((g,i)=>{const q=this.logic.chests[i];if(this.started&&g.visible&&q.gone){const v=g.getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y+.5,v.z,0xffd783,10)}g.visible=!q.gone;const p=q.owner?this.logic.players[q.owner]:q;g.position.set(p.x,q.owner?.65:.08,p.z)});this.fish.forEach((g,i)=>{const q=this.logic.fish(i,now);g.position.set(q.x,.65,q.z);g.rotation.y=Math.cos(now*(.65+i*.16)+i*2.1)>0?0:Math.PI});this.bubbles.forEach((m,i)=>m.position.set(Math.sin(i*7)*5,.2+(i%3)*.18,5-((i*.73+now*.8)%10)));for(const id of this.logic.ids){const p=this.logic.players[id];const diving=p.z>-3.6;this.chars.get(id)!.setRole(diving?'swim':null);this.actor(id,p.x,diving?.32:.15,p.z,now);this.chars.get(id)!.root.rotation.z=p.dx*.12}this.snapshot(now,{chests:this.logic.chests,air:this.logic.air,carry:this.logic.carry,stun:this.logic.stun,fish:[0,1,2].map(i=>this.logic.fish(i,now))})}
protected status(id:string){return '氧氣 '+Math.ceil(this.logic.air[id])+'s｜'+(this.logic.carry[id]>=0?'帶箱返回水面':'下潛尋找寶箱')}
protected visual(id:string){return {kind:'text' as const,title:'氧氣／寶箱',text:this.status(id),color:this.logic.air[id]<3?'#ef8885':'#87d4c1'}}
protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'寶箱1／3／5分｜搬回船上才計分｜碰魚掉箱、注意氧氣',960,126,27,'#fef08a')}

}
export default defineGame({gameId:"281-salvage-breath",thumbnail:"🤿",instructions:["下潛接近海底寶箱，按鍵短暫加速。","將寶箱帶回水面才計1／3／5分。","碰魚掉箱，氧氣耗盡會回到水面。"],controller:{"type":"joystick","actionButton":"加速游泳"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
