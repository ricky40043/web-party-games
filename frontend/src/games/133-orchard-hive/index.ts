import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {OrchardLogic,type Fruit} from './logic'
const PALETTE=[0xf43f5e,0xfb923c,0x9333ea,0x65a30d,0xeab308]
class Game extends ExpansionRound{
 private logic!:OrchardLogic
 private fruits:THREE.Group[]=[]
 private homes=new Map<string,THREE.Vector3>()
 private die!:THREE.Group
 private dieDots:THREE.Mesh[]=[]
 private bees:THREE.Group[]=[]
 private dropping:THREE.Group[]=[]
 private lastPick=-1
 constructor(ctx:GameContext){super(ctx,'果園蜂巢陷阱','輪流取 1 或 2 個｜別拿到蜂巢')}
 private fruit(k:Fruit){
  const g=new THREE.Group()
  if(k===4){
   for(let i=0;i<3;i++){const s=1-i*.19;const ring=mesh(g,new THREE.CylinderGeometry(.47*s,.58*s,.22,6),mat(PALETTE[k]),0,i*.19,0);ring.rotation.y=Math.PI/6}
   const hole=ball(g,.16,0x422006,0,.16,.49);hole.scale.set(1,.9,.3)
  }else if(k===2){for(let i=0;i<5;i++)ball(g,.21,PALETTE[k],Math.cos(i*Math.PI*.4)*.24,.22+Math.sin(i*Math.PI*.4)*.13,.05)}
  else{ball(g,.46,PALETTE[k],0,.32,0);cylinder(g,.05,.24,0x78350f,0,.81,0);const leaf=ball(g,.17,0x22c55e,.14,.87,0);leaf.scale.set(1.4,.25,.6)}
  return g
 }
 protected setup(){
  this.logic=new OrchardLogic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.turnMs ?? 2800) / 1000)
  box(this.field,28,.55,16,0x6ca34e,0,-.3,0)
  cylinder(this.field,1.1,7.5,0x805331,0,3.7,-4.5)
  for(let i=0;i<9;i++){const a=i*Math.PI*2/9;ball(this.field,2.1,0x329852,Math.cos(a)*3.1,7.4+Math.sin(i)*.65,-4.5+Math.sin(a)*1.8)}
  box(this.field,23,.36,2.3,0xb67a45,0,3.1,-.9)
  for(const z of [-2,.2])box(this.field,23,.5,.18,0xe8b87d,0,3.4,z)
  for(const x of [-10.6,10.6])box(this.field,.48,3.25,.55,0x8b5a36,x,1.4,-.9)
  for(let i=0;i<14;i++){const g=new THREE.Group();this.field.add(g);for(let k=0;k<5;k++){const f=this.fruit(k as Fruit);f.visible=false;g.add(f)}this.fruits.push(g)}
  for(let i=0;i<2;i++){const g=new THREE.Group();this.field.add(g);for(let k=0;k<5;k++){const f=this.fruit(k as Fruit);f.visible=false;g.add(f)}g.visible=false;this.dropping.push(g)}
  const basket=new THREE.Group();basket.position.set(-9.5,0,2);this.field.add(basket)
  mesh(basket,new THREE.CylinderGeometry(.78,.58,.55,12,1,true),mat(0xb78654),0,.36,0)
  cylinder(basket,.58,.12,0x7c5132,0,.08,0)
  const rim=mesh(basket,new THREE.TorusGeometry(.78,.065,8,24),mat(0xf0c591),0,.64,0);rim.rotation.x=Math.PI/2
  this.die=new THREE.Group();this.field.add(this.die);this.die.position.set(-9.5,2.15,3.2)
  box(this.die,1.3,1.3,1.3,0xf5cf59)
  for(const x of [-.32,0,.32])this.dieDots.push(ball(this.die,.115,0x553a19,x,0,.67))
  for(const [i,p] of this.ctx.players.entries()){
   const x=(i-(this.ctx.players.length-1)/2)*2.75,c=this.character(p.id,this.field,x,0,5.3);c.root.scale.setScalar(.78);this.homes.set(p.id,new THREE.Vector3(x,0,5.3))
   cylinder(this.field,.76,.11,p.hex,x,.05,5.3)
  }
  for(let i=0;i<8;i++){const b=new THREE.Group();ball(b,.16,0xfacc15);ball(b,.09,0x27272a,0,0,.12);for(const x of [-.16,.16]){const w=ball(b,.12,0xdbeafe,x,.08,0);w.scale.set(1.4,.32,1)}this.field.add(b);b.visible=false;this.bees.push(b)}
  this.camPos.set(0,15,29);this.camLook.set(0,2.7,0)
 }
 private sync(){
  for(const p of this.ctx.players){const alive=this.logic.alive.includes(p.id),mine=this.logic.current===p.id&&this.logic.phase==='choose';this.prompt(p.id,!alive?'已淘汰':mine?'輪到你：選 1 或 2！':this.logic.phase==='reveal'?'果實掉落中…':'等待其他玩家',alive?'存活':'出局',!mine||!alive)}
 }
 protected begin(){this.sync()}
 protected play(i:PlayerInput){if(i.inputType==='press'&&this.logic.choose(i.playerId,this.now)){this.ctx.audio.tick();this.sync()}}
 protected simulate(_dt:number,now:number){if(this.logic.step(now)){this.sync();this.ctx.audio.tick()}const p=this.logic.pick;if(p&&p.at!==this.lastPick){this.lastPick=p.at;if(p.out){this.ctx.audio.fail();this.spark(p.id,-9.5,1.8,3.2,0xfbbf24,12)}else this.ctx.audio.success()}}
 protected renderGame(dt:number,now:number){
  const pick=this.logic.pick,age=pick?Math.max(0,now-pick.at):0
  const shown=this.logic.queue
  this.fruits.forEach((g,i)=>{
   const kind=shown[i],slide=pick?pick.items.length*Math.max(0,1-age/.45):0;g.visible=kind!==undefined;g.children.forEach((c,k)=>c.visible=k===kind);g.position.set(-10.3+(i+slide)*1.57,3.42,-.8)
  })
  this.dropping.forEach((g,i)=>{const kind=pick?.items[i],u=Math.max(0,Math.min(1,(age-i*.08)/.48));g.visible=kind!==undefined&&u<1;g.children.forEach((c,k)=>c.visible=k===kind);g.position.set(-10.3+i*1.57+(-9.5-(-10.3+i*1.57))*u,3.42-2.85*u*u,-.8+2.8*u);g.rotation.z=u*Math.PI})
  const face=this.logic.phase==='reveal'&&pick?pick.count:this.logic.die(now)
  this.dieDots.forEach((d,i)=>d.visible=face===1?i===1:i!==1)
  this.die.rotation.y=this.logic.phase==='choose'?.12*Math.sin(now*8):0
  for(const [id,home] of this.homes){const c=this.chars.get(id)!,alive=this.logic.alive.includes(id),active=id===this.logic.current&&this.logic.phase!=='over',out=this.logic.eliminated[id],target=home.clone()
   if(active&&alive)target.set(-9.5,0,3.2)
   if(out!==undefined){target.set(home.x,0,8.4+Math.min(4,(now-out)*2));c.root.visible=now-out<2}
   this.faceMove(c,target.x-c.root.position.x,target.z-c.root.position.z,0);c.root.position.lerp(target,Math.min(1,dt*9))
   c.setAnimation(!alive?'lose':active&&this.logic.phase==='reveal'?'jump':'idle')
  }
  this.bees.forEach((b,i)=>{b.visible=!!pick?.out&&age<REVEAL_SHOW;if(b.visible){const c=this.chars.get(pick!.id)!,a=now*10+i*Math.PI/4;b.position.set(c.root.position.x+Math.cos(a)*(.7+i*.06),1.35+Math.sin(a*2)*.45,c.root.position.z+Math.sin(a)*.75);b.rotation.y=-a}})
  this.engine.canvas.dataset.previewOrchard=JSON.stringify({current:this.ctx.players.findIndex(p=>p.id===this.logic.current),phase:this.logic.phase,die:face,queue:shown})
 }
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>[p.id,this.logic.alive.includes(p.id)?'存活到最後':'存活 '+this.logic.eliminated[p.id].toFixed(1)+' 秒']))}
 protected isOver(){return this.logic.phase==='over'}
 protected reconnect(){this.sync()}
 protected extraHud(g:CanvasRenderingContext2D){
  const p=this.logic.pick,face=this.logic.phase==='reveal'&&p?p.count:this.logic.die(this.now)
  draw.text(g,'第 '+this.logic.stage+' 輪｜'+(this.ctx.player(this.logic.current)?.name??'玩家')+'｜剩 '+this.logic.alive.length+' 人',1030,126,28,'#fef08a')
  draw.text(g,this.logic.phase==='reveal'?(p?.out?'蜂巢！淘汰！':'取得 '+p?.items.length+' 個果實'):'目前 '+face+' 個｜'+Math.max(0,this.logic.deadline-this.now).toFixed(1)+' 秒',1000,171,28)
 }
}
const REVEAL_SHOW=.9
export default defineGame({gameId:'133-orchard-hive',thumbnail:'🍎',instructions:['依序輪流取果實，方塊數字在1和2間切換。','按鍵取目前顯示的數量；預先計算剩餘果實，拿到蜂巢就淘汰。','逾時自動取目前數量，每次淘汰重新排隊；最後存活者獲勝。'],controller:{type:'single-button',label:'取果實！'},scoring:{unit:'生存分'},create:ctx=>new Game(ctx)})
