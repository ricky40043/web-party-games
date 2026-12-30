import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"熔岩同步踏步","同隊同時左右交替踏步｜等待安全窗口")}
 private tracks:THREE.Group[]=[];private hazards:THREE.Group[][]=[[],[]];private platforms:THREE.Group[]=[]
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.syncMs ?? 550) / 1000);for(let side=0;side<2;side++){const g=new THREE.Group();g.position.x=side===0?-4.6:4.6;this.field.add(g);this.tracks.push(g);box(g,8,.15,18,0xd86b45,0,-.3,0);for(let i=0;i<31;i++)box(g,5.65,.18,.53, i%2?0x78899a:0x687b90,0,0,7.8-i*.52);for(const x of [-3.6,3.6])for(let j=0;j<8;j++){const m=ball(g,.48,0xf2b358,x,-.12,7.6-j*2.2);m.scale.set(1,.25,1)}for(let i=0;i<this.logic.obstacles.length;i++){const q=this.logic.obstacles[i],z=7.8-q.at*.52,h=new THREE.Group();g.add(h);h.position.z=z;if(i%2===0){ball(h,.45,0xf59c4a);ball(h,.23,0xf9d26b,0,.28,0)}else{for(const x of [-2.9,2.9])box(g,.18,3.5,.18,0x6d788d,x,1.75,z);box(h,5.65,.5,.75,0x45576c)}this.hazards[side].push(h)}const p=new THREE.Group();g.add(p);box(p,5.35,.14,.46,side===0?0xef8f80:0x67b4e8,0,.08,0);this.platforms.push(p);for(const [i,id] of this.logic.members[side].entries())this.character(id,p,(i-(this.logic.members[side].length-1)/2)*1.12,.2,0).root.scale.setScalar(.68)}this.camPos.set(0,23,24);this.camLook.set(0,0,0)}
 private stepFx=[0,0]
 protected renderGame(_dt:number,now:number){for(let side=0;side<2;side++){const s=this.logic.teams[side],p=this.platforms[side];p.position.z=7.8-s.progress*.52;if(this.started&&s.progress>this.stepFx[side]){const v=p.getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y+.15,v.z,0xffbc62,5)}this.stepFx[side]=s.progress;p.rotation.z=now<s.stun?.14*Math.sin(now*20):0;this.hazards[side].forEach((m,i)=>{m.position.y=this.logic.hazardHeight(i,now)});for(const id of this.logic.members[side]){const c=this.chars.get(id)!;c.setFacing(Math.PI);c.setAnimation(now<s.stun?'fall':s.pending.includes(id)?'attack':'run')}}this.snapshot(now,{teamOf:this.logic.teamOf,teams:this.logic.teams,obstacles:this.logic.obstacles})}
 protected status(id:string){const s=this.logic.teams[this.logic.teamOf[id]];return this.now<s.stun?'跌倒／等待':s.pending.includes(id)?'等待隊友':(s.foot===0?'左腳':'右腳')+'｜按踏步｜'+s.progress+'/30'}
 protected visual(id:string){const s=this.logic.teams[this.logic.teamOf[id]];return {kind:'grid' as const,title:'同步踏步 '+s.pending.length+'/'+this.logic.members[this.logic.teamOf[id]].length,rows:1,cols:2,cells:['左','右'].map((text,i)=>({text,selected:s.foot===i,color:i===s.foot?'#f3ba59':'#5e738b'}))}}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'紅隊 '+this.logic.teams[0].progress+'/30　｜　藍隊 '+this.logic.teams[1].progress+'/30')}
 protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"212-sync-dungeon",thumbnail:"🔥",instructions: ({ syncMs }) => ["照提示選左腳或右腳，全隊"+(syncMs ? `在 ${syncMs/1000} 秒內` : "一起")+"按踏步。","錯腳、不同步或踏進危險機關會跌倒，短暫停下。","避開熔岩火球與壓機，先達30步的隊伍勝。"],controller:{"type":"joystick","actionButton":"踏步"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
