import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"多球磚塊反彈","左右移動擋板反彈球打磚。")}
private rigs=new Map<string,{blocks:THREE.Mesh[];balls:THREE.Mesh[];paddle:THREE.Mesh}>();private palette=[0x829bb7,0xcaa08a,0xf3cd7a,0x82c8dd,0xe9908b]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration, (this.ctx.options?.respawnMs ?? 850) / 1000);for(const {p,group} of this.stationGrid(5,7)){const g=new THREE.Group();group.add(g);g.scale.setScalar(.56);box(g,8,.25,10.5,0x536c83,0,.05,0);for(const x of [-3.95,3.95])box(g,.25,.55,10,0x93a9b6,x,.32,0);box(g,8,.55,.25,0x93a9b6,0,.32,-4.95);const blocks=this.logic.bricks[p.id].map(q=>box(g,.88,.43,.55,this.palette[q.kind],q.x,.38,q.z));const balls=Array.from({length:5},()=>ball(g,.21,0xece3b7));const paddle=box(g,1.8,.35,.35,0x82cba9,0,.37,4.3);this.character(p.id,g,0,.2,5).root.scale.setScalar(.7);this.rigs.set(p.id,{blocks,balls,paddle})}this.cameraForStations();
// 單排時俯角加大，磚陣與球路才看得清楚；共用視角太平，場地只剩一條
if(this.ctx.players.length<=4){const d=Math.max(12,this.ctx.players.length*4.4+3.3);this.camPos.set(0,1.2+d*.8,d*.6)}}
protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id],r=this.rigs.get(id)!;this.actor(id,p.x,.18,4.95,now);r.paddle.position.x=p.x;r.blocks.forEach((m,i)=>{const q=this.logic.bricks[id][i];if(this.started&&m.visible&&q.gone){const v=m.getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y+.2,v.z,0xffd783,4)}m.visible=!q.gone});r.balls.forEach((m,i)=>{const q=this.logic.balls[id][i];m.visible=!!q;if(q){m.position.set(q.x,.47,q.z);(m.material as THREE.MeshStandardMaterial).color.setHex(q.pierce?0xe9988b:0xece3b7)}})}this.snapshot(now,{balls:this.logic.balls,bricks:this.logic.bricks})}
protected status(id:string){return '左右移動擋板｜'+this.logic.balls[id].length+' 顆球｜金磚3分'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'反彈打磚｜藍磚增球｜紅球穿透｜掉光球會重新發球',27)}

}
export default defineGame({gameId:"292-multiball-bricks",thumbnail:"🧱",instructions:["左右移動擋板反彈球打磚。","金磚3分，藍磚增球，紅球可穿透。","掉光球會重生，時間到最高分勝。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
