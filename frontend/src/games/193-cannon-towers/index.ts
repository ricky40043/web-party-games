import * as THREE from 'three'
import { defineGame,draw,type GameContext } from '@/sdk'
import { box,cylinder,mesh,mat } from '@/sdk/expansion-round'
import { BatchStage } from '@/sdk/batch-176-stage'
import { Logic } from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"雙塔砲擊競速","搖桿瞄準積木｜巨砲打鄰格、小砲打單格")}
 private blocks:THREE.Mesh[][]=[[],[]];private reticles=new Map<string,THREE.Mesh>();private guns=new Map<string,THREE.Group>();private removedAt:number[][]=[Array(24).fill(-1),Array(24).fill(-1)]
 private blockX(side:number,i:number){return (side===0?-4.9:4.9)+(i%6-2.5)*.95}
 private blockY(i:number){return .62+Math.floor(i/6)*.94}
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.cannonCooldownMs ?? 1400) / 1000);this.arena(19,11,0x899b9b);for(let s=0;s<2;s++){const x=s===0?-4.9:4.9;box(this.field,6.4,.3,2,s===0?0xe87b78:0x579fdf,x,.15,-2.9);for(let i=0;i<24;i++)this.blocks[s].push(box(this.field,.88,.86,.86,[0xe5a56b,0x83c4bf,0xe3cc7f,0xb1a4df][Math.floor(i/6)],this.blockX(s,i),this.blockY(i),-2.9))}
 for(const [i,id] of this.logic.ids.entries()){const s=this.logic.side(id),x=(s===0?-4.9:4.9)+(s===0?0:(this.logic.crew.indexOf(id)-(this.logic.crew.length-1)/2)*.8);const c=this.character(id,this.field,x,0,3.4);c.root.scale.setScalar(.57);c.setFacing(Math.PI);const gun=new THREE.Group();this.field.add(gun);gun.position.set(x,.45,2.3);cylinder(gun,s===0?.44:.28,.45,0x526679);const barrel=cylinder(gun,s===0?.24:.14,1.2,0x3b526a,0,.3,-.42);barrel.rotation.x=Math.PI/2;this.guns.set(id,gun);const ret=mesh(this.field,new THREE.TorusGeometry(.36+i*.018,.034,6,24),mat(this.ctx.player(id)?.hex??0xffffff));this.reticles.set(id,ret)}this.camPos.set(0,10,24);this.camLook.set(0,2,0)}
 protected renderGame(_dt:number,now:number){for(let s=0;s<2;s++)this.blocks[s].forEach((m,i)=>{if(!this.logic.blocks[s][i]){if(this.removedAt[s][i]<0){this.removedAt[s][i]=now;if(this.started){const v=m.getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y,v.z,0xffb66a,6);this.particles.spawnDust(v.x,v.y,v.z,3)}}const age=now-this.removedAt[s][i];m.position.y=this.blockY(i)-age*3;m.rotation.z=age*4;m.visible=age<.35}else{m.position.y=this.blockY(i);m.visible=true}});for(const id of this.logic.ids){const p=this.logic.players[id],s=this.logic.side(id),x=this.blockX(s,p.cursor),y=this.blockY(p.cursor);const r=this.reticles.get(id)!;r.position.set(x,y,-2.39);const gun=this.guns.get(id)!;gun.rotation.y=Math.atan2(gun.position.x-x,5.2);gun.scale.z=now-p.last<.15?.78:1;const c=this.chars.get(id)!;c.setAnimation(now-p.last<.22?'attack':'idle')}this.snapshot(now,{solo:this.logic.solo,blocks:this.logic.blocks})}
 protected status(id:string){return (id===this.logic.solo?'巨砲｜鄰格爆破':'小砲｜精準單格')+'｜剩 '+this.logic.blocks[this.logic.side(id)].filter(Boolean).length+' 格'}
 protected visual(id:string){const p=this.logic.players[id];return {kind:'grid' as const,title:'塔面瞄準',rows:4,cols:6,cells:[3,2,1,0].flatMap(y=>Array.from({length:6},(_,x)=>{const i=y*6+x;return {text:this.logic.blocks[this.logic.side(id)][i]?'■':'',selected:p.cursor===i,muted:!this.logic.blocks[this.logic.side(id)][i],color:'#8cbcc1'}}))}}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'巨砲拆除 '+this.logic.total(0)+'/24　｜　小砲隊 '+this.logic.total(1)+'/24')}
 protected details() {
  const g = this.logic
  const totals = ['巨砲 ' + g.total(0) + ' 塊', '小砲隊 ' + g.total(1) + ' 塊']
  return Object.fromEntries(g.ids.map(id => [id, totals[g.side(id)]]))
 }
 protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"193-cannon-towers",thumbnail:"🧱",instructions: ({ cannonCooldownMs }) => ["兩方各有一座積木塔，用搖桿移動瞄準點，按發射拆除積木。","巨砲打中心和相鄰格，小砲打單格。"+(cannonCooldownMs ? `巨砲冷卻 ${cannonCooldownMs/1000} 秒。` : ""),"先拆光自己塔的隊伍勝，時間到比較已拆積木數。"],controller:{"type":"joystick","actionButton":"發射"},scoring:{unit:"分"},create:ctx=>new Game(ctx)})
