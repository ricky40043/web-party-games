import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"河道重艇金幣競爭","搖桿在水道移動，按鍵短衝刺。")}
private boats=new Map<string,THREE.Group>();private coins:THREE.Mesh[]=[];private banks:THREE.Mesh[]=[];private waves:THREE.Mesh[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.coinCount);box(this.field,12,.25,15,0x6cacc5,0,-.16,0);for(let i=0;i<30;i++)this.banks.push(box(this.field,2.5,.48,.95,0x8caa88));for(let i=0;i<20;i++)this.waves.push(box(this.field,.85,.025,.07,0xa7d7e0,(i%5-2)*1.2,.025,0));for(const id of this.logic.ids){const g=new THREE.Group();this.field.add(g);const big=id===this.logic.solo,b=ball(g,big?.9:.57,big?0xe4ae77:0x82b9d7,0,.32,0);b.scale.set(.85,.42,1.7);box(g,big?.9:.5,.12,big?1.7:.85,0xd9ccb0,0,.57,0);const c=this.character(id,g,0,.61,0);c.root.scale.setScalar(big?.8:.65);c.setFacing(Math.PI);this.boats.set(id,g)}for(const _ of this.logic.coins){const m=cylinder(this.field,.23,.09,0xf2ca74);m.rotation.x=Math.PI/2;this.coins.push(m)}this.camPos.set(0,21,24);this.camLook.set(0,.3,0)}
private scoreFx=new Map<string,number>()
 private wakeAt=new Map<string,number>()
 protected renderGame(_dt:number,now:number){for(let i=0;i<15;i++){const z=((i+now*4)%15)-7.5,w=this.logic.width(now+(1-z)/4);for(let k=0;k<2;k++)this.banks[i*2+k].position.set((k?1:-1)*(w+1.25),.1,z)}this.waves.forEach((m,i)=>m.position.z=((Math.floor(i/5)*3.75+now*4)%15)-7.5);for(const id of this.logic.ids){const p=this.logic.players[id],g=this.boats.get(id)!;g.visible=now>=this.logic.returnAt[id];g.position.set(p.x,.08,p.z);g.rotation.y=-p.dx*.3;g.rotation.z=-p.dx*.1;if(this.started&&g.visible){if(now-(this.wakeAt.get(id)??-Infinity)>.24){this.wakeAt.set(id,now);this.particles.spawnSparks(p.x,.12,p.z+.55,0x9de5fc,2)}if(p.score>(this.scoreFx.get(id)??0))this.particles.spawnSparks(p.x,.7,p.z,0xffd77a,8)}this.scoreFx.set(id,p.score);this.chars.get(id)!.setAnimation(now<this.logic.boost[id]?'run':'idle')}this.coins.forEach((m,i)=>{const q=this.logic.coins[i];m.visible=now>=q.at&&!q.gone&&q.z<7;m.position.set(q.x,.35,q.z);m.rotation.y=now*3});this.snapshot(now,{coins:this.logic.coins.filter(q=>now>=q.at&&!q.gone&&q.z<7),width:this.logic.width(),solo:this.logic.solo,returnAt:this.logic.returnAt})}
protected status(id:string){return this.now<this.logic.returnAt[id]?'落水，2秒後回場':(id===this.logic.solo?'重艇可推開小艇':'小艇移動較快')+'｜搶金幣'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'重艇對小艇｜避開河道邊緣｜'+this.logic.coins.length+' 枚金幣｜隊伍平均分',27)}
 protected details() {
  const g = this.logic
  const totals = ['重艇 ' + g.total(0) + ' 幣', '小艇平均 ' + Number((g.total(1) / Math.max(1, g.crew.length)).toFixed(2)) + ' 幣']
  return Object.fromEntries(g.ids.map(id => [id, totals[g.side(id)]]))
 }
 protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"295-waterway-scooters",thumbnail:"🌊",instructions:["搖桿在水道移動，按鍵短衝刺。","重艇可撞開小艇，小艇更靈活。","跌落2秒後回場，收集金幣比較隊伍平均分。"],controller:{"type":"joystick","actionButton":"衝刺"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
