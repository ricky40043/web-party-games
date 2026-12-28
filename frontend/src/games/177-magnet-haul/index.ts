import * as THREE from 'three'
import { defineGame,draw,type GameContext } from '@/sdk'
import { box,ball,cylinder } from '@/sdk/expansion-round'
import { BatchStage } from '@/sdk/batch-176-stage'
import { Logic } from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"磁力飛船搬運賽","移動到金屬球附近按吸取，空中靠近磁鐵的球自動")}
 private orbs:THREE.Mesh[]=[];private ships:THREE.Group[]=[];private delivered=new Map<string,number>()
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.grabMs ?? 200) / 1000);this.arena(15,15,0x738996);for(let i=-6;i<=6;i+=2){box(this.field,.04,.02,14,0xb4c6cf,i,.02,0);box(this.field,14,.02,.04,0xb4c6cf,0,.02,i)}for(const p of this.ctx.players){const q=this.logic.players[p.id];cylinder(this.field,1.13,.13,p.hex,q.homeX,.04,q.homeZ);const ship=new THREE.Group();this.field.add(ship);cylinder(ship,.9,.23,0x9db9d8,0,1.15,0);const dome=ball(ship,.54,p.hex,0,1.4,0);dome.scale.y=.55;cylinder(ship,.26,.45,0x374151,0,.68,0);box(ship,.64,.18,.18,0xe85a66,0,.42,0);for(const x of [-.25,.25])box(ship,.14,.3,.18,0xe85a66,x,.3,0);this.ships.push(ship);this.character(p.id,ship,0,1.25,0).root.scale.setScalar(.43)}this.orbs=this.logic.balls.map(b=>ball(this.field,.22,b.value===3?0xffc940:0xe2e8f0));this.camPos.set(0,20,21);this.camLook.set(0,.8,0)}
 protected renderGame(_dt:number,now:number){this.chars.forEach(c=>c.stepUp(0.54,1.25));for(const [i,id] of this.logic.ids.entries()){const p=this.logic.players[id],ship=this.ships[i];ship.position.set(p.x,Math.sin(now*4+i)*.08,p.z);ship.rotation.z=-p.dx*.13;if(this.started&&p.score>(this.delivered.get(id)??0)){this.particles.spawnSparks(p.homeX,.5,p.homeZ,0xffd76d,12);this.delivered.set(id,p.score)}const c=this.chars.get(id)!;this.faceMove(c,p.dx,p.dz);c.setAnimation(Math.hypot(p.dx,p.dz)>.15?'run':'idle')}this.logic.balls.forEach((b,i)=>{const m=this.orbs[i];m.visible=!b.gone;if(b.owner){const p=this.logic.players[b.owner],j=p.cargo.indexOf(b);m.position.set(p.x+Math.cos(j*2.4)*.35,.24+(j%2)*.21,p.z+Math.sin(j*2.4)*.35)}else m.position.set(b.x,b.y+.22,b.z)});this.snapshot(now,{balls:this.logic.balls})}
 protected status(id:string){const p=this.logic.players[id];return '載貨 '+p.cargo.length+'/6 ｜回自己顏色基地入庫'}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'銀球 1 分　金球 3 分　搬回基地才計分',960,126,28,'#fef08a')}
}
export default defineGame({gameId:"177-magnet-haul",thumbnail:"🧲",instructions:["移動到金屬球附近按吸取，空中靠近磁鐵的球自動吸附","銀球1分、金球3分；搬回玩家顏色基地才能計分，負重會減速","共用礦場及個人基地，球數依玩家數增加"],controller:{type:'joystick',actionButton:"吸取"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
