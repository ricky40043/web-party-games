import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,mesh,mat,cylinder} from '@/sdk/expansion-round'
import {GardenLogic} from './logic'
class Game extends ExpansionRound{
 private logic!:GardenLogic;private cloud=new THREE.Group();private drops:THREE.Mesh[]=[];private plants=new Map<string,THREE.Group>();private pots=new Map<string,THREE.Group>();private hazards:{g:THREE.Group;head:THREE.Mesh}[]=[]
 constructor(ctx:GameContext){super(ctx,'追雨雲種花大賽','追著雨雲澆水｜躲開地洞障礙')}
 protected setup(){this.logic=new GardenLogic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.cloudIntervalMs ?? 2500) / 1000);const w=this.logic.w,h=this.logic.h
 box(this.field,w*2,.4,h*2,0xceb58a,0,-.22,0);for(const x of [-w,w]){box(this.field,.14,.9,h*2,0x99734b,x,.45,0);for(let z=-h;z<=h;z+=2)cylinder(this.field,.12,1.2,0x805a39,x,.6,z)}
 for(const z of [-h,h])box(this.field,w*2,.9,.14,0x99734b,0,.45,z)
 this.field.add(this.cloud);const r=this.logic.rainRadius;for(let k=0;k<9;k++){const a=k*Math.PI*2/9;ball(this.cloud,r*.59,0x8c9dae,Math.cos(a)*r*.52,4.5+Math.sin(k)*.2,Math.sin(a)*r*.52)}ball(this.cloud,r*.8,0xa5b3c1,0,4.8,0)
 const circle=mesh(this.cloud,new THREE.RingGeometry(r-.05,r+.05,48),mat(0x22d3ee),0,.04,0);circle.rotation.x=-Math.PI/2
 for(let i=0;i<38;i++){const d=cylinder(this.cloud,.022,.35,0x76d6ff);this.drops.push(d)}
 for(const p of this.ctx.players){const s=this.logic.players[p.id],c=this.character(p.id,this.field,s.x,0,s.y);const pot=new THREE.Group();pot.position.set(0,1.08,.44);c.root.add(pot);mesh(pot,new THREE.CylinderGeometry(.37,.26,.47,12),mat(0xb86736));cylinder(pot,.34,.04,0x49382c,0,.24,0);const g=new THREE.Group();g.position.y=.24;pot.add(g);cylinder(g,.05,1.0,0x258b43,0,.5,0);for(const x of [-1,1]){const leaf=ball(g,.27,0x3aa75b,x*.18,.43,0);leaf.scale.set(1.4,.27,.75)}for(let j=0;j<6;j++){const a=j*Math.PI/3;ball(g,.18,0xf8bb45,Math.cos(a)*.23,.99,Math.sin(a)*.23)}ball(g,.17,0xe87b42,0,1.06,0);this.plants.set(p.id,g);this.pots.set(p.id,pot)}
 for(let i=0;i<4;i++){const g=new THREE.Group();this.field.add(g);cylinder(g,.8,.04,0x6a4530,0,.02,0);const ring=mesh(g,new THREE.RingGeometry(.82,.99,32),mat(0xf97316),0,.06,0);ring.rotation.x=-Math.PI/2;const head=ball(g,.62,0x9f7953);ball(head,.21,0xead2b2,0,-.1,.48);for(const x of [-.18,.18])ball(head,.06,0x1e293b,x,.14,.55);g.visible=false;this.hazards.push({g,head})}
 this.camPos.set(0,25,25);this.camLook.set(0,.3,0)}
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.set(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y))}
 protected simulate(dt:number,now:number){for(const id of this.logic.step(dt,now)){const p=this.logic.players[id];this.ctx.audio.fail();this.spark(id,p.x,1,p.y,0xffbf58,9);this.prompt(id,'暈眩！稍後繼續追雨')}}
 protected renderGame(_dt:number,now:number){const c=this.logic.cloud,r=this.logic.rainRadius;this.cloud.position.set(c.x,0,c.y);this.drops.forEach((d,i)=>{const a=i*2.39996,rad=Math.sqrt((i+.5)/this.drops.length)*r;d.position.set(Math.cos(a)*rad,.18+((i*.39+now*7)%3.8),Math.sin(a)*rad)})
 for(const [id,c] of this.chars){const p=this.logic.players[id];c.root.position.set(p.x,0,p.y);if(Math.hypot(p.vx,p.vy)>.1){const a=Math.atan2(p.vx,p.vy);c.setFacing(a);this.pots.get(id)!.position.set(Math.sin(a)*.44,1.08,Math.cos(a)*.44)}c.setAnimation(now<p.stunUntil?'hit':Math.hypot(p.vx,p.vy)>.2?'run':'idle');this.plants.get(id)!.scale.setScalar(.25+Math.min(1.4,p.water/110))}
 this.hazards.forEach((r,i)=>{const h=this.logic.hazards[i];r.g.visible=!!h;if(h){r.g.position.set(h.x,0,h.y);r.head.position.y=now<h.at?-.65:.55+.1*Math.sin(now*12)}})
 this.engine.canvas.dataset.previewGarden=JSON.stringify({cloud:c,players:this.ctx.players.map(p=>this.logic.players[p.id]),hazards:this.logic.hazards,now})}
 protected scores(){return this.logic.scores()}
 protected disconnect(id:string){this.logic.clear(id)}
 protected reconnect(id:string){this.prompt(id,'追著雨雲澆水！',this.logic.players[id].water.toFixed(1))}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'雨區內累積水量｜橙色圈預告障礙',960,126,29,'#fef08a')}
}
export default defineGame({gameId:'142-rain-garden',thumbnail:'🌧️',instructions:['移動到雨雲下方，持續澆水讓植物長大。','小心其他玩家碰撞，以及中途從地洞冒出的障礙。','30秒累積水量最多者獲勝。'],controller:{type:'joystick'},scoring:{unit:'水量'},create:ctx=>new Game(ctx)})
