import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"金幣障礙長廊","自動前進，左右移動收集金幣。")}
private rigs=new Map<string,{tiles:THREE.Mesh[];items:THREE.Group[];rails:THREE.Mesh[]}>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.penalty);for(const {p,group} of this.stationGrid(5.1,7)){const root=new THREE.Group();group.add(root);root.scale.setScalar(.55);box(root,8.9,.12,13,0x4c647b,0,-1.5,0);const tiles:THREE.Mesh[]=[],rails:THREE.Mesh[]=[];for(let j=0;j<14;j++){tiles.push(box(root,5,.3,.9,0xb8a58b));for(let k=0;k<2;k++)rails.push(box(root,.07,.05,.87,0xf0ce83))}const items:THREE.Group[]=[];for(let j=0;j<12;j++){const g=new THREE.Group();root.add(g);const c=cylinder(g,.25,.085,0xeac363,0,.38,0);c.rotation.x=Math.PI/2;g.userData.coin=c;const crusher=box(g,1.15,.95,.8,0x8093a8,0,.6,0);g.userData.crusher=crusher;g.userData.roller=cylinder(g,.38,1.05,0xb88b73,0,.45,0);g.userData.roller.rotation.z=Math.PI/2;items.push(g)}this.character(p.id,root,0,.08,2).root.scale.setScalar(.78);this.rigs.set(p.id,{tiles,items,rails})}this.cameraForStations()}
protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id],r=this.rigs.get(id)!;this.actor(id,p.x,.06,2,now);this.chars.get(id)!.setAnimation(now<this.logic.stun[id]?'hit':'run');r.tiles.forEach((m,i)=>{const z=((i+now*4)%14)-10,w=this.logic.width(now+(2-z)/4);m.position.set(0,-.15,z);m.scale.x=w*2/5;for(let k=0;k<2;k++){const b=r.rails[i*2+k];b.position.set((k?1:-1)*w,.03,z)}});const upcoming=this.logic.gates.map((q,i)=>({q,i})).filter(({q,i})=>q.at-now<=3&&q.at>=now-.35&&!this.logic.checked[id].includes(i));r.items.forEach((g,j)=>{const e=upcoming[j];g.visible=!!e;if(e){const q=e.q;g.position.set(this.logic.obstacle(q,now),.06,2-(q.at-now)*4);g.userData.coin.visible=q.kind===0;g.userData.coin.rotation.y=now*4;g.userData.crusher.visible=q.kind===1;g.userData.roller.visible=q.kind===2;g.userData.roller.rotation.x=now*5}})}this.snapshot(now,{gates:this.logic.gates.filter(q=>q.at>=now),width:this.logic.width(),stun:this.logic.stun})}
protected status(id:string){return this.now<this.logic.stun[id]?'失誤！扣'+this.logic.coinPenalty+'枚':'左右移動｜保持在窄橋內'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'自動前進｜撿金幣｜碰障礙或跌落扣'+this.logic.coinPenalty+'枚')}

}
export default defineGame({gameId:"268-coin-obstacle-road",thumbnail:"🪙",instructions: ({ penalty }) => ["自動前進，左右移動收集金幣。","保持在窄橋範圍內，避開壓板及滾輪。","碰障礙或跌落會停一下"+(penalty === undefined ? "。" : penalty ? `，扣 ${penalty} 枚金幣。` : "，不扣金幣。")],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
