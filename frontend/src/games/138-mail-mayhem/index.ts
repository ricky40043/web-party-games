import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {MailLogic} from './logic'
class Game extends ExpansionRound{
 private logic!:MailLogic;private parcels:THREE.Group[]=[];private held=new Map<string,THREE.Group>();private postman=new THREE.Group()
 constructor(ctx:GameContext){super(ctx,'郵差搶信大作戰','拾信後交給移動郵差｜粉信3分')}
 private envelope(parent:THREE.Object3D){const g=new THREE.Group();parent.add(g);box(g,.82,.54,.10,0xffffff);const flap=mesh(g,new THREE.ConeGeometry(.43,.4,3),mat(0x94a3b8),0,.04,.061);flap.rotation.z=Math.PI;flap.scale.z=.08;return g}
 private tint(g:THREE.Group,value:number){(g.children[0] as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>).material.color.setHex(value===3?0xfb7185:0xffffff)}
 protected setup(){this.logic=new MailLogic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.mailIntervalPercent);const w=this.logic.halfW,h=this.logic.halfH
 box(this.field,2*w,.38,2*h,0xa0c9bd,0,-.2,0);for(let x=-w+1;x<w;x+=2)for(let z=-h+1;z<h;z+=2)box(this.field,1.89,.045,1.89,0xe5dfc7,x,.035,z)
 box(this.field,6,3.1,2.2,0xf1d09b,0,1.5,-h-1.1);const roof=mesh(this.field,new THREE.ConeGeometry(3.9,1.5,4),mat(0x0d6571),0,3.8,-h-1.1);roof.rotation.y=Math.PI/4;box(this.field,1.2,2.1,.12,0x5d4534,0,1.05,-h+.04)
 for(const x of [-w,w])for(const z of [-h,h]){cylinder(this.field,.18,2.5,0x64748b,x,1.25,z);ball(this.field,.35,0xfef3c7,x,2.5,z)}
 this.field.add(this.postman);ball(this.postman,.53,0xf3c58e,0,1.34,0);box(this.postman,.85,.85,.58,0x2563eb,0,.71,0);cylinder(this.postman,.57,.17,0x1e3a8a,0,1.79,0);box(this.postman,.62,.48,.22,0xb45309,.51,.74,-.12);for(const x of [-.22,.22]){ball(this.postman,.1,0x222222,x,1.42,.48);box(this.postman,.27,.34,.36,0x334155,x,.16,0)}
 for(const p of this.ctx.players){const s=this.logic.players[p.id],c=this.character(p.id,this.field,s.x,0,s.y);const g=this.envelope(c.root);g.position.set(0,.9,.65);g.visible=false;this.held.set(p.id,g)}
 for(let i=0;i<26;i++){const g=this.envelope(this.field);g.visible=false;this.parcels.push(g)}
 this.camPos.set(0,22+w*.45,22+w*.4);this.camLook.set(0,.4,-.5)}
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.set(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y))}
 protected simulate(dt:number,now:number){const e=this.logic.step(dt,now);for(const id of e.picked){this.ctx.audio.tick();this.prompt(id,'交給郵差！',this.logic.players[id].score+' 分')}for(const d of e.delivered){const p=this.logic.players[d.id];this.spark(d.id,p.x,1.4,p.y,d.value===3?0xfb7185:0xffffff,7);this.ctx.audio.success();this.prompt(d.id,'繼續找信件！',p.score+' 分')}}
 protected renderGame(_dt:number,now:number){const m=this.logic.carrier;this.postman.position.set(m.x,.08,m.y);this.postman.rotation.y=Math.atan2(Math.cos(now*.63)*this.logic.halfW*.62*.63,Math.cos(now*.91+.8)*4.1*.91)
 this.parcels.forEach((g,i)=>{const l=this.logic.letters[i];g.visible=!!l;if(l){this.tint(g,l.value);const y=Math.max(0,l.landAt-now);g.position.set(l.x,.14+y*5,l.y);g.rotation.set(-Math.PI/2+y,now*.6+l.id,0)}})
 for(const p of this.ctx.players){const s=this.logic.players[p.id],c=this.chars.get(p.id)!,g=this.held.get(p.id)!;c.root.position.set(s.x,.08,s.y);if(Math.hypot(s.vx,s.vy)>.1)c.setFacing(Math.atan2(s.vx,s.vy));c.setAnimation(Math.hypot(s.vx,s.vy)>.2?'run':'idle');g.visible=s.held!==0;this.tint(g,s.held)}
 this.engine.canvas.dataset.previewMail=JSON.stringify({carrier:m,letters:this.logic.letters,players:this.ctx.players.map(p=>this.logic.players[p.id]),now})}
 protected scores(){return this.logic.scores()}
 protected disconnect(id:string){this.logic.clear(id)}
 protected reconnect(id:string){this.prompt(id,this.logic.players[id].held?'交給郵差！':'拾取信件！',this.logic.players[id].score+' 分')}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'白信1分｜粉信3分｜交付才計分',960,126,29,'#fef08a')}
}
export default defineGame({gameId:'138-mail-mayhem',thumbnail:'✉️',instructions:['移動至落地信件即可拾取，每次最多拿一封。','追上移動中的藍衣郵差，自動交信計分。粉色信3分，普通信1分。','30秒內得分最高者勝。'],controller:{type:'joystick'},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
