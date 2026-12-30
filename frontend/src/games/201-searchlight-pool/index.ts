import { duelLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"深夜探照燈追捕","泳者潛水躲藏｜探照燈同時重疊")}
 private lamps=new Map<string,{disc:THREE.Mesh;cone:THREE.Mesh;origin:THREE.Vector3}>();private bubbles:THREE.Mesh[]=[];private water!:THREE.Mesh
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.diveMs ?? 2200) / 1000);this.arena(15,15,0x2d456b);this.water=box(this.field,12.5,.16,12.5,0x205f85,0,.08,0);(this.water.material as THREE.MeshStandardMaterial).metalness=.25;for(const x of [-6.5,6.5])box(this.field,.52,.23,13.4,0xa4b5c6,x,.15,0);for(const z of [-6.5,6.5])box(this.field,13.4,.23,.52,0xa4b5c6,0,.15,z);for(const [i,id] of this.logic.crew.entries()){const a=i*2*Math.PI/this.logic.crew.length,origin=new THREE.Vector3(Math.cos(a)*7,4,Math.sin(a)*7);cylinder(this.field,.13,4,0x8a9ab6,origin.x,2,origin.z);ball(this.field,.27,0xf4dfa5,origin.x,4,origin.z);const color=this.ctx.player(id)?.hex??'#f5db85';const disc=new THREE.Mesh(new THREE.CircleGeometry(this.logic.radius,32),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.36,depthWrite:false}));disc.rotation.x=-Math.PI/2;this.field.add(disc);const cone=new THREE.Mesh(new THREE.ConeGeometry(this.logic.radius,1,24,1,true),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.12,side:THREE.DoubleSide,depthWrite:false}));this.field.add(cone);this.character(id,this.field,origin.x,0,origin.z).root.scale.setScalar(.6);this.lamps.set(id,{disc,cone,origin})}this.character(this.logic.solo).root.scale.setScalar(.75);for(let i=0;i<6;i++)this.bubbles.push(ball(this.field,.09,0xc9eff6));this.camPos.set(0,20,23);this.camLook.set(0,.2,0)}
 protected renderGame(_dt:number,now:number){const p=this.logic.players[this.logic.solo],diving=now<this.logic.diveUntil;this.actor(this.logic.solo,p.x,.18,p.z,now);const c=this.chars.get(this.logic.solo)!;c.root.visible=!diving;c.setAnimation(diving?'idle':'run');this.bubbles.forEach((b,i)=>{b.visible=diving&&this.logic.diveUntil-now>1.6;b.position.set(p.x+Math.sin(i*2)*.4,.25+(now*2+i*.17)%1,p.z+Math.cos(i*2)*.4)});for(const [id,rig] of this.lamps){const q=this.logic.players[id],end=new THREE.Vector3(q.x,.2,q.z),delta=rig.origin.clone().sub(end);rig.disc.position.copy(end);rig.cone.position.copy(end.clone().add(rig.origin).multiplyScalar(.5));rig.cone.scale.y=delta.length();rig.cone.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());this.chars.get(id)!.setAnimation('idle')}this.snapshot(now,{solo:this.logic.solo,diving,diveUntil:this.logic.diveUntil,required:this.logic.required})}
 protected status(id:string){return id===this.logic.solo?this.now<this.logic.diveUntil?'潛水中':this.now<this.logic.breathUntil?'換氣中':'可移動｜按潛水':'探照燈｜需要 '+this.logic.required+' 盞同時照到'}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'需要 '+this.logic.required+' 盞燈重疊泳者｜注意氣泡與出水',27)}
 protected details() { return duelLabels(this.logic, '泳者', '燈手隊') }
 protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"201-searchlight-pool",thumbnail:"🔦",instructions:["泳者搖桿移動，按潛水可短暫隱藏，浮起呼吸時短暫不能移動。","燈手移動自己的探照圈，需要指定數量的光圈同時覆蓋泳者才捕獲。","30秒內未捕獲則泳者勝；潛水有3.5秒冷卻。"],controller:{"type":"joystick","actionButton":"潛水"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
