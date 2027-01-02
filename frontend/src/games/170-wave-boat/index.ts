import { soloLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,mesh,mat,cylinder} from '@/sdk/expansion-round'
import {Logic} from './logic'
class Game extends ExpansionRound{
 private logic!:Logic;private rings:THREE.Mesh[]=[]
 constructor(ctx:GameContext){super(ctx,'浪潮跳躍攻防','船手重踏發波｜岸邊跳躍閃避')}
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.crewJumpMs ?? 580) / 1000);cylinder(this.field,8.5,.2,0x40abc7,0,-.45,0);const shore=mesh(this.field,new THREE.RingGeometry(1.85,6.7,64),mat(0xdbbe83),0,-.01,0);shore.rotation.x=-Math.PI/2;for(let i=0;i<24;i++){const a=i*Math.PI/12;cylinder(this.field,.16,.15,0x927b64,Math.cos(a)*6.6,.08,Math.sin(a)*6.6)}box(this.field,1.8,.42,2.6,0x9f693f,0,.2,0);box(this.field,1.45,.12,2.15,0xdec08b,0,.47,0);for(const id of this.logic.ids)this.character(id);for(let i=0;i<8;i++){const ring=mesh(this.field,new THREE.TorusGeometry(1,.075,7,64),mat(0x93e7ff),0,.18,0);ring.rotation.x=Math.PI/2;this.rings.push(ring)}this.camPos.set(0,19,21);this.camLook.set(0,0,0)}
 protected begin(){for(const id of this.logic.ids)this.reconnect(id)}
 protected reconnect(id:string){this.prompt(id,id===this.logic.solo?'船手：跳後再按重踏':'岸邊：搖桿移動，跳過浪')}
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.axis(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y));if(i.inputType==='press'&&this.logic.press(i.playerId,this.now)){this.ctx.audio.whoosh();const p=this.logic.players[i.playerId];if(i.playerId===this.logic.solo)this.spark(i.playerId,p.x,.55,-p.y,0xa5edf9,8)}}
 protected simulate(dt:number,now:number){this.logic.step(dt,now)}
 protected disconnect(id:string){this.logic.axis(id,0,0)}
 protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id],c=this.chars.get(id)!,h=this.logic.jumpHeight(id, now);c.root.position.set(p.x,h+(id===this.logic.solo?.5:0),-p.y);c.root.visible=!p.out;this.faceMove(c,p.dx,-p.dy);c.setAnimation(h>.05?'jump':Math.hypot(p.dx,p.dy)>.15?'run':'idle')}this.rings.forEach((m,i)=>{const w=this.logic.waves[i];m.visible=!!w;if(w){m.scale.setScalar(w.r);(m.material as THREE.MeshStandardMaterial).color.setHex(w.force>2?0xfde047:0x9cefff)}});this.engine.canvas.dataset.previewWave=JSON.stringify({players:this.logic.ids.map(id=>({...this.logic.players[id],id})),solo:this.logic.solo,waves:this.logic.waves,now,pending:this.logic.pending})}
 protected details() { return soloLabels(this.logic, this.logic.soloWon(), '船手', '岸邊隊') }
 protected scores(){return this.logic.scores()}protected teams(){return this.logic.teamOf}protected isOver(){return this.logic.over()||super.isOver()}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'船手 '+(this.ctx.player(this.logic.solo)?.name??'')+' ｜ 岸邊剩 '+this.logic.ids.filter(id=>id!==this.logic.solo&&!this.logic.players[id].out).length+' 人')}
}
export default defineGame({gameId:"170-wave-boat",thumbnail:"🌊",instructions:["中央船手按跳，空中再按重踏製造強波；普通跳落下也有小波。","岸邊玩家用搖桿移動，在波浪抵達時跳起躲避。","被推落水即淘汰，30秒有任何岸邊玩家存活則多人隊勝。"],controller:{"type":"joystick","actionButton":"跳／重踏"},scoring:{unit:"勝負"},create:ctx=>new Game(ctx)})
