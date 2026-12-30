import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"旋環五色連珠","左右旋環｜落球｜同色相連消除")}
 private rigs=new Map<string,{rotor:THREE.Group;balls:THREE.Mesh[][];next:THREE.Mesh;marker:THREE.Mesh}>();private colors=[0xed7579,0x55bdd7,0xf0cc60]
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.matchSize);for(const {p,group} of this.stationGrid(5.3,5.8)){const rotor=new THREE.Group();group.add(rotor);rotor.position.set(0,.32,-.4);cylinder(rotor,2.08,.18,0x33455f);for(const r of [.8,1.35,1.9]){const ring=mesh(rotor,new THREE.TorusGeometry(r,.035,6,48),mat(0x9aaec0));ring.rotation.x=Math.PI/2;ring.position.y=.11}const balls=Array.from({length:8},(_,x)=>Array.from({length:3},(_,y)=>{const a=x*Math.PI/4,r=1.7-y*.5,m=ball(rotor,.21,0xffffff,Math.sin(a)*r,.30,Math.cos(a)*r);m.visible=false;return m}));const marker=mesh(group,new THREE.ConeGeometry(.2,.45,3),mat(0xf3de82),0,1.04,1.3);marker.rotation.x=Math.PI;const next=ball(group,.3,0xffffff,0,1.65,1.3);this.character(p.id,group,0,.1,2.25).root.scale.setScalar(.55);this.rigs.set(p.id,{rotor,balls,next,marker})}this.cameraForStations()}
 private clearFx=new Map<string,number>()
 protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const b=this.logic.boards[id],p=this.logic.players[id],r=this.rigs.get(id)!;r.rotor.rotation.y=-b.cursor*Math.PI/4;if(this.started&&p.score>(this.clearFx.get(id)??0)){const v=r.rotor.getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y+1,v.z,0xffdf8c,12)}this.clearFx.set(id,p.score);for(let x=0;x<8;x++)for(let y=0;y<3;y++){const v=b.cells[x][y],m=r.balls[x][y];m.visible=v>=0;if(v>=0)(m.material as THREE.MeshStandardMaterial).color.setHex(this.colors[v]);m.scale.setScalar(now-b.flash<.16?1.15:1)}(r.next.material as THREE.MeshStandardMaterial).color.setHex(this.colors[b.next]);r.next.position.y=1.3+Math.max(0,b.at-now)*.45;r.marker.scale.setScalar(b.overflow>=0?1.3+.2*Math.sin(now*12):1);this.chars.get(id)!.setAnimation(p.out?'fall':now-p.last<.2?'attack':'idle')}this.snapshot(now,{boards:this.logic.boards})}
 protected status(id:string){const b=this.logic.boards[id];return this.logic.players[id].out?'溢出淘汰':b.overflow>=0?'落點已滿！旋轉換位':'下一顆 '+['紅','藍','黃'][b.next]+'｜已消除 '+this.logic.players[id].score}
 protected visual(id:string){const b=this.logic.boards[id];return {kind:'grid' as const,title:'旋環展開｜下一顆 '+['紅●','藍◆','黃▲'][b.next],rows:3,cols:8,cells:[2,1,0].flatMap(y=>b.cells.map((c,x)=>({text:c[y]<0?'':['●','◆','▲'][c[y]],color:c[y]<0?'#334155':['#ed7579','#55bdd7','#f0cc60'][c[y]],selected:b.cursor===x})))}}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'同色相連 ≥ '+this.logic.matchSize+' 消除｜滿柱須轉開')}
 
}
export default defineGame({gameId:"204-orbit-five",thumbnail:"🟣",instructions:({matchSize})=>["左右搖桿旋轉自己的圓環，按落球或等自動落球。","同色"+(matchSize?" "+matchSize+" 顆以上":"球連到指定數量，")+"在環向或徑向相連會消除，剩餘球向外重排。","落點滿時有2秒調整機會；45秒內累積消除球數最多勝。"],controller:{"type":"joystick","actionButton":"落球"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
