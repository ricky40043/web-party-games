import { duelLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"三職吊籠水池圍捕","單人游泳避籠、按鍵衝游，避開魚。")}
private cageProp=new THREE.Group();private pointer!:THREE.Mesh;private fish:THREE.Group[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.warningMs ?? 650) / 1000);this.arena(13,13,0x8bb6c9);box(this.field,11,.07,11,0x76bccc,0,.02,0);for(const x of [-5.65,5.65])box(this.field,.48,.65,11.8,0xa8c7ca,x,.32,0);for(const z of [-5.65,5.65])box(this.field,11.8,.65,.48,0xa8c7ca,0,.32,z);for(const x of [-6,6])cylinder(this.field,.15,5.8,0x8598a8,x,2.9,-5.8);box(this.field,12.2,.19,.19,0x8598a8,0,5.8,-5.8);this.field.add(this.cageProp);box(this.cageProp,2.2,.15,2.2,0x758da3,0,1.9,0);for(const x of [-1,1])for(let j=0;j<5;j++)box(this.cageProp,.065,1.95,.065,0xc2d2db,x,.96,(j-2)*.5);for(const z of [-1,1])for(let j=0;j<3;j++)box(this.cageProp,.065,1.95,.065,0xc2d2db,(j-1)*.5,.96,z);this.pointer=mesh(this.field,new THREE.TorusGeometry(1.08,.05,6,32),mat(0xf3ce82));this.pointer.rotation.x=Math.PI/2;for(let i=0;i<3;i++){const g=new THREE.Group();this.field.add(g);const m=ball(g,.4,0xe5a47e);m.scale.set(1.45,.8,.9);mesh(g,new THREE.ConeGeometry(.28,.6,3),mat(0xe4be8b),-.6,0,0).rotation.z=Math.PI/2;ball(g,.055,0x52657a,.34,.12,.28);this.fish.push(g)}this.character(this.logic.solo).root.scale.setScalar(.77);for(const [i,id] of this.logic.crew.entries())this.character(id,this.field,(i-(this.logic.crew.length-1)/2)*1.4,.4,6.3).root.scale.setScalar(.62);this.camPos.set(0,21,24);this.camLook.set(0,.7,0)}
protected renderGame(_dt:number,now:number){const q=this.logic.cage,fall=this.logic.readyAt>now?Math.max(0,Math.min(1,(this.logic.dropAt-now)/this.logic.warningMs)):1,raise=this.logic.readyAt>now&&now>=this.logic.dropAt?Math.max(0,Math.min(1,(now-this.logic.dropAt)/1.2)):fall;this.cageProp.position.set(q.x,.07+raise*3.3,q.z);this.pointer.position.set(q.x,.07,q.z);(this.pointer.material as THREE.MeshStandardMaterial).color.setHex(now<this.logic.readyAt?0xe58b79:0xf3ce82);this.fish.forEach((m,i)=>{const p=this.logic.fish(i,now);m.position.set(p.x,.42,p.z);m.rotation.y=Math.cos(now*.9+i*2)>0?0:Math.PI});const p=this.logic.players[this.logic.solo];this.actor(this.logic.solo,p.x,.07,p.z,now);for(const id of this.logic.crew)this.chars.get(id)!.setAnimation(now-this.logic.players[id].last<.2?'attack':'idle');this.snapshot(now,{solo:this.logic.solo,cage:q,dropAt:this.logic.dropAt,readyAt:this.logic.readyAt,roles:Object.fromEntries(this.logic.crew.map(id=>[id,this.logic.role(id)])),fish:[0,1,2].map(i=>this.logic.fish(i,now))})}
protected status(id:string){return id===this.logic.solo?'游泳閃避｜避開魚與落籠':(['左右移籠','上下移籠','落籠','雙軸及落籠','上下及落籠'][this.logic.role(id)])+'｜'+(this.now<this.logic.readyAt?'吊籠冷卻':'準備就緒')}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'單人逃生｜攻方分工左右、上下、落籠')}
 protected details() { return duelLabels(this.logic, '泳者', '攻方') }
 protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"283-three-role-cage",thumbnail:"🪝",instructions:["單人游泳避籠、按鍵衝游，避開魚。","攻方分工控制左右、上下及落籠，低人數合併職責。","30秒抓住單人攻方勝，否則單人勝。"],controller:{"type":"joystick","actionButton":"落籠／衝游"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
