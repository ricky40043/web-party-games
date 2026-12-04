import * as THREE from 'three'
import { defineGame, draw, type GameContext, type PlayerInput } from '@/sdk'
import { ExpansionRound, box, cylinder, power } from '@/sdk/expansion-round'
import { DiscLogic, trajectory, FLIGHT } from './logic'
class Game extends ExpansionRound{
 private logic!:DiscLogic
 private towers:THREE.Group[]=[]
 private discs=new Map<string,THREE.Group>()
 private last=new Map<string,number>()
 constructor(ctx:GameContext){super(ctx,'迴旋飛鏢團','揮動投鏢｜頂端三分｜合作打靶')}
 protected setup(){
  this.logic=new DiscLogic(this.ctx.players.map(p=>p.id),this.ctx.random)
  box(this.field,24,.35,21,0xd6b47a,0,-.23,-2)
  box(this.field,24,.3,2,0x334155,0,.05,5.7)
  this.camPos.set(0,17.5,30);this.camLook.set(0,1,-2)
  this.ctx.players.forEach((p,i)=>{
    const x=(i-(this.ctx.players.length-1)/2)*2.6,c=this.character(p.id,this.field,x,0,6)
    c.setFacing(Math.PI)
    cylinder(this.field,.83,.08,p.hex,x,.04,5.8)
    const g=new THREE.Group()
    const arm=box(g,1.15,.14,.28,p.hex,-.35,0,0);arm.rotation.y=.55
    const arm2=box(g,1.15,.14,.28,0xfbbf24,.35,0,0);arm2.rotation.y=-.55
    g.visible=false;this.field.add(g);this.discs.set(p.id,g)
  })
  this.logic.targets.forEach(t=>{
    const g=new THREE.Group()
    t.parts.forEach((_,i)=>{const part=new THREE.Group();cylinder(part,.62,.63,i===t.parts.length-1?0xfbbf24:0x168aad);box(part,.65,.18,.12,0xf8fafc,0,0,.61);part.position.y=.55+i*.74;g.add(part)})
    this.field.add(g);this.towers.push(g)
  })
  for(const x of [-12,12])for(const z of [-11,-5,1]){cylinder(this.field,.45,1.4,0xa97845,x,.7,z);cylinder(this.field,.56,.12,0xfbbf24,x,1.42,z);box(this.field,.8,.16,.8,0x168aad,x,.1,z)}
  for(let j=0;j<12;j++)box(this.field,1.45,.035,.09,0xffedb7,(j-5.5)*1.8,.015,-10.5)
 }
 protected play(i:PlayerInput){if(i.inputType!=='swing')return;if(this.logic.fire(i.playerId,this.now,power(i.inputData?.power))){this.last.set(i.playerId,this.now);this.chars.get(i.playerId)?.setAnimation('attack',1.7);this.ctx.audio.whoosh()}}
 protected simulate(dt:number,now:number){const old={...this.logic.scores};this.logic.step(dt,now);for(const p of this.ctx.players)if(old[p.id]!==this.logic.scores[p.id]){this.ctx.audio.score();const d=this.discs.get(p.id);if(d?.visible){this.spark(p.id,d.position.x,d.position.y,d.position.z,0xffd23f,10)}this.prompt(p.id,'再接再厲！',this.logic.scores[p.id]+' 分')}}
 protected renderGame(_dt:number,now:number){
  this.logic.targets.forEach((t,i)=>{const g=this.towers[i];g.position.set(t.x,0,t.z);g.children.forEach((m,j)=>m.visible=t.parts[j])})
  for(const [id,g] of this.discs){const f=this.logic.flights.find(v=>v.id===id);g.visible=!!f;if(f){const p=trajectory(f,now);g.position.set(p.x,p.y,p.z);g.rotation.y=now*15}else if(now-(this.last.get(id)??-10)>.3)this.chars.get(id)?.setAnimation('idle')}
 }
 protected scores(){return this.logic.scores}
 protected teams(){return Object.fromEntries(this.ctx.players.map(p=>[p.id,'coop']))}
 protected isOver(){return this.now>=30+FLIGHT}
 protected extraHud(g:CanvasRenderingContext2D){const sum=Object.values(this.logic.scores).reduce((a,b)=>a+b,0);draw.text(g,'全隊 '+sum+' 分',960,126,36,'#fef08a')}
}
export default defineGame({gameId:'114-returning-disc',thumbnail:'🪃',instructions:['將手機向前揮，投出迴旋飛鏢；也可按住蓄力後放開。','飛鏢飛出並返回，力道決定高度；打中移動塔身得一分、頂端得三分。','30 秒合作累積分數，最後投出的飛鏢仍可得分。'],controller:{type:'swing',swingDirection:'any',safetyNotice:true},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
