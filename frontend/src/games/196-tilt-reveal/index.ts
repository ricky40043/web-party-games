import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"斜板翻圖競速","移動重心｜滑球翻開全圖")}
 private rigs=new Map<string,{pivot:THREE.Group;tiles:THREE.Mesh[];ball:THREE.Mesh}>()
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.jumpCooldownMs ?? 800) / 1000);for(const {p,group} of this.stationGrid(5.4,5.6)){const pivot=new THREE.Group();group.add(pivot);pivot.position.y=.65;box(pivot,4.55,.24,4.55,0x98673c);for(const x of [-2.12,2.12])box(pivot,.23,.36,4.4,0xc49763,x,.15,0);for(const z of [-2.12,2.12])box(pivot,4.4,.36,.23,0xc49763,0,.15,z);const tiles=[];for(let j=0;j<16;j++){const x=j%4-1.5,z=Math.floor(j/4)-1.5;box(pivot,.97,.065,.97,[0xf1b87a,0x56bbaa,0x6599d7,0xe9d26c][(Math.floor(j/4)+j%4)%4],x,.16,z);tiles.push(box(pivot,.95,.10,.95,0xd2c1a3,x,.24,z))}const b=ball(pivot,.22,0xd2e6f1,0,.51,0);(b.material as THREE.MeshStandardMaterial).metalness=.7;this.character(p.id,pivot,0,.3,0).root.scale.setScalar(.62);this.rigs.set(p.id,{pivot,tiles,ball:b})}this.cameraForStations()}
 protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id],b=this.logic.boards[id],r=this.rigs.get(id)!;const age=now-b.jump,jump=age>=0&&age<.65;r.pivot.rotation.x=p.z*.085*(jump?.18:1);r.pivot.rotation.z=-p.x*.085*(jump?.18:1);r.tiles.forEach((m,i)=>{m.visible=!b.revealed[i]});r.ball.position.set(b.x,.44,b.z);r.ball.rotation.x+=b.vz*.045;r.ball.rotation.z-=b.vx*.045;this.actor(id,p.x,.31+(jump?Math.sin(age/.65*Math.PI)*.85:0),p.z,now);if(jump)this.chars.get(id)!.setAnimation('jump')}this.snapshot(now,{boards:this.logic.boards})}
 protected status(id:string){const b=this.logic.boards[id];return b.finish>=0?'翻圖完成！':'已翻開 '+b.revealed.filter(Boolean).length+'/16 格'}
 protected visual(id:string){const b=this.logic.boards[id];return {kind:'grid' as const,title:'翻圖板｜● 是滾球',rows:4,cols:4,cells:b.revealed.map((v,i)=>({text:i===Math.floor(b.z+2)*4+Math.floor(b.x+2)?'●':v?'✓':'',color:v?'#52bba9':'#8a7966',selected:v}))}}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'球滑過格子即翻開｜靠近板邊加大傾斜',26)}
 protected details() {
  return Object.fromEntries(this.logic.ids.map(id => {
   const finish = this.logic.boards[id].finish
   return [id, finish >= 0 ? '完成 ' + finish.toFixed(3) + ' 秒' : this.logic.players[id].score + '/16 格']
  }))
 }
}
export default defineGame({gameId:"196-tilt-reveal",thumbnail:"🖼️",instructions:["搖桿控制角色走動，靠近哪邊就讓那邊的板面傾斜。","利用滾球慣性翻遍 16 格；跳躍時短暫減少重心影響。","先翻完圖者勝，未翻完依格數比較。"],controller:{"type":"joystick","actionButton":"跳躍"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
