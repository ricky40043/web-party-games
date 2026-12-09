import * as THREE from 'three'
import { defineGame,draw,type GameContext } from '@/sdk'
import { box,ball,cylinder } from '@/sdk/expansion-round'
import { BatchStage } from '@/sdk/batch-176-stage'
import { Logic } from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"金幣輪盤重踏","跳起再按重踏｜炸彈清空金幣")}
 private dials=new Map<string,{needle:THREE.Group;coins:THREE.Mesh[];bomb:THREE.Group}>()
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.landingLockMs ?? 450) / 1000);for(const {p,group} of this.stationGrid(5.2,6)){cylinder(group,1.42,.28,0x37465e,0,.16,-.65);for(let i=0;i<8;i++){const a=i*Math.PI/4;const v=this.logic.values[i];const m=box(group,.7,.12,.5,v<0?0xf05b5b:v===0?0x64748b:0xe8b84b,Math.sin(a)*1.03,.34,-.65+Math.cos(a)*1.03);m.rotation.y=a}const needle=new THREE.Group();group.add(needle);needle.position.set(0,.46,-.65);box(needle,.13,.12,1.2,0xeaf5ff,0,0,.48);const coins=Array.from({length:5},(_,i)=>cylinder(group,.31,.105,0xffd64e,0,.53+i*.12,-.65));const bomb=new THREE.Group();group.add(bomb);bomb.position.set(0,.75,-.65);ball(bomb,.38,0x252a3c);box(bomb,.08,.24,.08,0xef8354,.15,.39,0).rotation.z=.5;this.dials.set(p.id,{needle,coins,bomb});this.character(p.id,group,0,.1,1.6).root.scale.setScalar(.8)}this.cameraForStations()}
 protected renderGame(_dt:number,now:number){for(const [i,id] of this.logic.ids.entries()){const p=this.logic.players[id],d=this.dials.get(id)!,v=this.logic.value(id,now),age=now-this.logic.jump[id];d.needle.rotation.y=((Math.floor(now/.2)+i*3)%8)*Math.PI/4;d.coins.forEach((m,j)=>m.visible=j<v);d.bomb.visible=v<0;const c=this.chars.get(id)!;c.root.position.y=.1+(age>=0&&age<=.85?Math.sin(age/.85*Math.PI)*1.6:0);c.setAnimation(age>=0&&age<=.85?'jump':now-p.hit<.3?'attack':'idle');if(now-p.hit<.13){d.needle.scale.y=.7;d.bomb.scale.setScalar(1.15)}else{d.needle.scale.y=1;d.bomb.scale.setScalar(1)}}this.snapshot(now,{jumps:this.logic.jump,values:this.logic.ids.map(id=>this.logic.value(id,now))})}
 protected status(id:string){return this.now-this.logic.jump[id]<.85?'空中！再按重踏':'按下跳起｜看準金幣'}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'黃色金幣加分｜紅色炸彈清空分數',960,126,28,'#fef08a')}
 
}
export default defineGame({gameId:"189-coin-roulette",thumbnail:"🎰",instructions:["輪盤不斷轉換金幣數量與危險格。","按一次跳起，空中再次按下重踏，取得當下顯示的金幣。","踏中紅色炸彈清空已得金幣；20 秒內累積最多金幣勝。"],controller:{"type":"single-button","label":"跳／重踏"},scoring:{unit:"分"},create:ctx=>new Game(ctx)})
