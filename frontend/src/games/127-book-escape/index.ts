import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,mesh,cylinder} from '@/sdk/expansion-round'
import {BookLogic,W,H} from './logic'
class Game extends ExpansionRound{
 private logic!:BookLogic
 private pageRoot=new THREE.Group()
 private pageMesh!:THREE.Mesh
 private rings:THREE.Mesh[]=[]
 private displayed=0
 constructor(ctx:GameContext){super(ctx,'巨書躲躲樂','看洞口的位置｜書頁落下前跑進去')}
 protected setup(){
  this.logic=new BookLogic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.restMs ?? 750) / 1000)
  box(this.field,31,.7,24,0xb27e47,0,-1.05,0)
  box(this.field,2*W+.8,.26,2*H+.9,0x694b72,0,-.45,0)
  for(let i=0;i<8;i++)box(this.field,2*W+.18,.046,2*H+.18,i%2?0xe5cb99:0xd5b683,0,-.32+i*.046,0)
  box(this.field,2*W,.08,2*H,0xf5e6bc,0,.075,0)
  for(let i=0;i<8;i++)for(const x of [-6.6,6.6])box(this.field,1.9,.012,.07,0xc5aa77,x,.122,-4.5+i*1.2)
  const spine=cylinder(this.field,.22,2*W+.4,0x886a43,0,.08,-H);spine.rotation.z=Math.PI/2
  this.pageRoot.position.set(0,.16,-H);this.field.add(this.pageRoot)
  this.pageMesh=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshStandardMaterial({color:0xf4dfae,side:THREE.DoubleSide,roughness:.93}));this.pageRoot.add(this.pageMesh)
  for(let i=0;i<5;i++){const ring=mesh(this.field,new THREE.RingGeometry(.91,1,48),new THREE.MeshBasicMaterial({color:0x249a6b,side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.y=.129;this.rings.push(ring)}
  for(const p of this.ctx.players)this.character(p.id)
  for(let i=0;i<4;i++){const y=-.35+i*.49;box(this.field,2.8,.48,4.8,[0x735999,0x4c858c,0x9f6655,0x5d7397][i],12,y,-6);box(this.field,2.62,.27,4.75,0xffedc9,12,y,-5.97);box(this.field,.14,.49,4.85,0xc59b70,10.66,y,-6)}
  this.camPos.set(0,23,25);this.camLook.set(0,1,0)
  this.rebuild()
 }
 private rebuild(){
  const shape=new THREE.Shape();shape.moveTo(-W,0);shape.lineTo(W,0);shape.lineTo(W,2*H);shape.lineTo(-W,2*H);shape.closePath()
  for(const h of this.logic.holes){const path=new THREE.Path();path.absarc(h.x,H+h.y,h.r,0,Math.PI*2,true);shape.holes.push(path)}
  this.pageMesh.geometry.dispose();this.pageMesh.geometry=new THREE.ExtrudeGeometry(shape,{depth:.035,bevelEnabled:false,curveSegments:24})
  this.rings.forEach((r,i)=>{const h=this.logic.holes[i];r.visible=!!h;if(h){r.position.set(h.x,.129,h.y);r.scale.setScalar(h.r)}})
  this.displayed=this.logic.page
 }
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.set(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y))}
 protected simulate(dt:number,now:number){
  const falls=this.logic.step(dt,now)
  if(this.logic.page!==this.displayed){this.rebuild();this.ctx.audio.whoosh()}
  for(const id of falls){this.ctx.audio.fail();this.prompt(id,'被書頁壓扁了！','出局',true);const p=this.logic.players[id];this.spark(id,p.x,.15,p.y,0xe8c77e,10);this.particles.spawnDust(p.x,.15,p.y,6)}
  if(this.logic.phase==='landed'&&falls.length===0&&Math.abs(now-this.logic.landAt)<dt+.01)this.ctx.audio.hit()
 }
 protected renderGame(_dt:number,now:number){
  this.pageRoot.rotation.x=-this.logic.angle(now)
  this.rings.forEach((r,i)=>{const h=this.logic.holes[i];if(h){const m=r.material as THREE.MeshBasicMaterial;m.color.setHex(this.logic.phase==='landed'?0x249a6b:0x28bc7f)}})
  for(const [id,c] of this.chars){const p=this.logic.players[id],age=p.outAt===null?0:Math.max(0,now-p.outAt);c.root.position.set(p.x,.13,p.y);c.root.visible=p.outAt===null||age<.74;c.root.scale.set(1,p.outAt===null?1:Math.max(.035,1-age*6),1);if(Math.hypot(p.vx,p.vy)>.1)c.setFacing(Math.atan2(p.vx,p.vy));c.setAnimation(p.outAt!==null?'lose':Math.hypot(p.vx,p.vy)>.2?'run':'idle')}
  this.engine.canvas.dataset.previewBook=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),holes:this.logic.holes})
 }
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>[p.id,this.logic.players[p.id].pages+' 頁'+(this.logic.players[p.id].outAt===null?' · 存活':'')]))}
 protected isOver(){return this.logic.phase==='over'||super.isOver()}
 protected disconnect(id:string){this.logic.clear(id)}
 protected reconnect(id:string){this.prompt(id,'跑進洞口',this.logic.players[id].pages+' 頁',this.logic.players[id].outAt!==null)}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'第 '+this.logic.page+' 頁 · 剩 '+this.logic.alive.length+' 人',960,126,32,'#fef08a');draw.text(g,this.logic.phase==='landed'?'翻頁！':Math.max(0,this.logic.landAt-this.now).toFixed(1)+' 秒後落下',960,168,26)}
}
export default defineGame({gameId:'127-book-escape',thumbnail:'📖',instructions:['用手機搖桿移動，找出巨書頁上的洞口。','地面綠圈是洞口位置，書頁落下時整個角色必須在洞內；可以共享洞口。','翻頁越來越快，被壓扁就淘汰，最後存活者獲勝。'],controller:{type:'joystick'},scoring:{unit:'生存分'},create:ctx=>new Game(ctx)})
