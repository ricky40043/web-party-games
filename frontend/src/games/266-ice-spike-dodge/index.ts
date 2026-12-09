import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"冰場刺球生存","冰面滑行有慣性，避開反彈刺球。")}
private hazards:THREE.Group[]=[];private trails=new Map<string,THREE.Mesh>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.jumpCooldownMs ?? 950) / 1000);this.arena(12,12,0xb7dce9);for(let i=-5;i<=5;i++){box(this.field,.025,.015,11.3,0xd7ecf1,i,.025,0);box(this.field,11.3,.015,.025,0xd7ecf1,0,.025,i)}for(const x of [-5.8,5.8])box(this.field,.3,1.1,12,0x668fae,x,.55,0);for(const z of [-5.8,5.8])box(this.field,12,1.1,.3,0x668fae,0,.55,z);for(let i=0;i<3;i++){const g=new THREE.Group();this.field.add(g);ball(g,.61,0x76879c);for(let j=0;j<10;j++){const a=j*Math.PI/5,m=mesh(g,new THREE.ConeGeometry(.18,.36,6),mat(0xc6d5df),Math.sin(a)*.64,0,Math.cos(a)*.64);m.rotation.x=Math.PI/2;m.rotation.y=a}ball(g,.18,0xebba6c,0,.56,0);this.hazards.push(g)}this.characters(.78);for(const id of this.logic.ids){const m=mesh(this.field,new THREE.TorusGeometry(.4,.04,6,24),mat(this.ctx.player(id)?.hex??'#d7b878'));m.rotation.x=Math.PI/2;this.trails.set(id,m)}this.camPos.set(0,20,22);this.camLook.set(0,.3,0)}
protected renderGame(_dt:number,now:number){this.hazards.forEach((g,i)=>{const q=this.logic.spikes[i];g.visible=now>=q.at;g.position.set(q.x,.67,q.z);g.rotation.set(now*q.vz*.6,0,-now*q.vx*.6)});for(const id of this.logic.ids){const p=this.logic.players[id],h=this.logic.height(id,now);this.actor(id,p.x,.06+h,p.z,now);if(h>.1&&!p.out)this.chars.get(id)!.setAnimation('jump');const m=this.trails.get(id)!;m.visible=!p.out;m.position.set(p.x,.055,p.z)}this.snapshot(now,{spikes:this.logic.spikes,jump:this.logic.jump,stun:this.logic.stun})}
protected status(id:string){return this.logic.players[id].out?'已淘汰':this.now<this.logic.stun[id]?'暈眩！':'滑行避開刺球｜跳上對手可暈眩'}
protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'刺球 '+this.logic.spikes.filter(q=>q.at<=this.now).length+'/3｜冰上慣性｜存活 '+this.logic.ids.filter(id=>!this.logic.players[id].out).length,960,126,27,'#fef08a')}

}
export default defineGame({gameId:"266-ice-spike-dodge",thumbnail:"🧊",instructions:["冰面滑行有慣性，避開反彈刺球。","每10秒增加一顆；跳上對手可使其暈眩。","最後存活者勝。"],controller:{"type":"joystick","actionButton":"跳躍"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
