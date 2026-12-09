import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"升層星塊消除","移動游標｜抓取同色群｜搬至欄頂")}
 private rigs=new Map<string,{blocks:THREE.Mesh[][];stars:THREE.Mesh[][];reticle:THREE.Group;held:THREE.Mesh[]}>();private palette=[0xe9787e,0x62b8d7,0xe8bd59,0x71c29a]
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.riseSeconds);for(const {p,group} of this.stationGrid(5.5,6)){box(group,4.6,.23,1.4,0x65728d,0,.12,-1);box(group,4.35,3.95,.12,0x2f3d57,0,2.12,-1.48);box(group,4.45,.075,.14,0xf47870,0,3.62,-.67);const blocks=Array.from({length:6},(_,x)=>Array.from({length:9},(_,y)=>box(group,.61,.49,.58,0x8accc2,(x-2.5)*.67,.47+y*.52,-1.02)));const stars=Array.from({length:6},(_,x)=>Array.from({length:9},(_,y)=>{const m=mesh(group,new THREE.OctahedronGeometry(.13),mat(0xffffff),(x-2.5)*.67,.47+y*.52,-.67);m.rotation.z=Math.PI/4;return m}));const reticle=new THREE.Group();group.add(reticle);for(const y of [-.27,.27])box(reticle,.72,.04,.04,0xffffff,0,y,0);for(const x of [-.35,.35])box(reticle,.04,.55,.04,0xffffff,x,0,0);const held=Array.from({length:12},(_,i)=>box(group,.22,.22,.24,0xffffff,(i%6-2.5)*.27,.38+Math.floor(i/6)*.27,.1));this.character(p.id,group,0,.12,1.65).root.scale.setScalar(.65);this.rigs.set(p.id,{blocks,stars,reticle,held})}this.cameraForStations();this.camLook.y+=1;this.camPos.y-=1}
 private clearFx=new Map<string,number>()
 protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const b=this.logic.boards[id],r=this.rigs.get(id)!,p=this.logic.players[id];if(this.started&&p.score>(this.clearFx.get(id)??0)){const v=r.reticle.getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y,v.z,0xffdf83,14)}this.clearFx.set(id,p.score);for(let x=0;x<6;x++)for(let y=0;y<9;y++){const q=b.cols[x][y],m=r.blocks[x][y],s=r.stars[x][y];m.visible=!!q;s.visible=!!q?.star;if(q){(m.material as THREE.MeshStandardMaterial).color.setHex(this.palette[q.color]);m.scale.setScalar(now-b.flash<.15?1.08:1)}}r.reticle.position.set((b.cx-2.5)*.67,.47+b.cy*.52,-.62);r.held.forEach((m,i)=>{m.visible=i<b.held.length;if(m.visible)(m.material as THREE.MeshStandardMaterial).color.setHex(this.palette[b.held[i].color])});this.chars.get(id)!.setAnimation(p.out?'fall':now-p.last<.2?'attack':'idle')}this.snapshot(now,{boards:this.logic.boards})}
 protected status(id:string){const b=this.logic.boards[id];return this.logic.players[id].out?'堆疊過高淘汰':b.highAt>=0?'警告：超過紅線！':b.held.length?'已抓取 '+b.held.length+' 塊｜選欄放置':'選擇普通方塊並抓取'}
 protected visual(id:string){const b=this.logic.boards[id];return {kind:'grid' as const,title:'已抓 '+b.held.length+' 塊｜★ 不可搬',rows:7,cols:6,cells:Array.from({length:7},(_,i)=>6-i).flatMap(y=>b.cols.map((c,x)=>({text:c[y]?.star?'★':c[y]?['●','◆','▲','■'][c[y].color]:'',color:c[y]?['#e9787e','#62b8d7','#e8bd59','#71c29a'][c[y].color]:'#334155',selected:b.cx===x&&b.cy===y})))}}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'同色 ≥ 5 消除｜星塊額外10分｜留意升層紅線',960,126,27,'#fef08a')}
 
}
export default defineGame({gameId:"205-rising-star-blocks",thumbnail:"⭐",instructions:["搖桿移動游標，按抓取取得連通的普通同色方塊群，再按放至目標欄頂。","星塊不能搬動，同色五塊以上相連即消除；星塊額外10分。","方塊每4秒由底部升起；堆太高持續3秒淘汰，60秒內最高分獲勝。"],controller:{"type":"joystick","actionButton":"抓取／放置"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
