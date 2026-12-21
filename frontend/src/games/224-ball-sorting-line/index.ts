import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"球類傳遞分類線","左右推回中選球，推住＋按鍵傳球，向下＋按鍵投筐。")}
private balls:THREE.Group[]=[];private kinds=['棒球','排球','足球','籃球'];private colors=[0xf0e7d1,0xf2c763,0x92a4b7,0xe69155]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.spawnMs ?? 720) / 1000);this.arena(18,11,0x8fa4b8);box(this.field,16,.36,2.7,0x6a7e96,0,.18,0);for(let j=0;j<4;j++){const x=(j-1.5)*4,g=new THREE.Group();this.field.add(g);g.position.set(x,0,-2.5);cylinder(g,.75,.16,this.colors[j],0,.15,0);for(let k=0;k<12;k++){const a=k*Math.PI/6;box(g,.07,.83,.07,0x52687e,Math.sin(a)*.73,.6,Math.cos(a)*.73)}const rim=mesh(g,new THREE.TorusGeometry(.76,.07,8,32),mat(this.colors[j]),0,1,0);rim.rotation.x=Math.PI/2;ball(g,.34,this.colors[j],0,1.45,0);box(this.field,.1,.05,2.4,0xdbe5e7,x+2,.4,0)}for(let i=0;i<16;i++){const g=new THREE.Group();this.field.add(g);const b=ball(g,.3,0xffffff,0,.3,0);for(let j=0;j<3;j++){const m=mesh(g,new THREE.TorusGeometry(.3,.023,5,20),mat(0x46566c),0,.3,0);m.rotation.set(j*Math.PI/3,0,j*Math.PI/2)}g.userData.body=b;this.balls.push(g)}for(const [i,id] of this.logic.ids.entries())this.character(id,this.field,(i%4-1.5)*4,.06,2.2+Math.floor(i/4)*1.35).root.scale.setScalar(.7);this.camPos.set(0,13,23);this.camLook.set(0,.5,0)}
protected renderGame(_dt:number,now:number){this.balls.forEach((g,i)=>{const b=this.logic.balls[i];g.visible=!!b;if(b){const j=this.logic.balls.filter(q=>q.station===b.station).indexOf(b);g.position.set((b.station-1.5)*4+(j-1.5)*.68,.41,0);g.rotation.y=now*.8;const chosen=this.logic.front(b.station)===b;g.scale.setScalar(chosen?1.18:.88);g.position.y+=chosen?.24:0;(g.userData.body.material as THREE.MeshStandardMaterial).color.setHex(this.colors[b.kind])}});for(const [i,id] of this.logic.ids.entries()){const p=this.logic.players[id];this.actor(id,(p.cursor-1.5)*4,.06,2.2+Math.floor(i/4)*1.35,now)}this.snapshot(now,{balls:this.logic.balls,total:this.logic.total,stations:Object.fromEntries(this.logic.ids.map(id=>[id,this.logic.stations(id)]))})}
protected status(id:string){const s=this.logic.players[id].cursor,b=this.logic.front(s);if(!this.logic.available(id))return '隊友操作中｜2 秒後可接手';return '本站 '+this.kinds[s]+'｜'+(b?'已選 '+this.kinds[b.kind]:'等待傳球')}
protected visual(id:string){return {kind:'grid' as const,title:this.status(id),rows:1,cols:4,cells:this.kinds.map((text,i)=>({text,detail:this.logic.front(i)?this.kinds[this.logic.front(i)!.kind]:'空',selected:i===this.logic.players[id].cursor,color:'#'+this.colors[i].toString(16)}))}}
protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'合作總分 '+this.logic.total+'｜正確 +1、錯誤 -1',960,126,28,'#fef08a')}

}
export default defineGame({gameId:"224-ball-sorting-line",thumbnail:"🏀",instructions:["左右推回中選球，推住＋按鍵傳球，向下＋按鍵投筐。","向上切站。同站輪流，等 2 秒可接手。","全員合作，正確加1，錯誤扣1。"],controller:{"type":"joystick","actionButton":"傳球／投筐"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
