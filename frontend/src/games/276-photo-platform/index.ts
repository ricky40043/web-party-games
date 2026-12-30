import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"攝影棚搶鏡大戰","搶中央攝影台。")}
private flash!:THREE.Mesh;private cameraProp=new THREE.Group();private rings:THREE.Mesh[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.rounds);this.arena(14,14,0xb3a6c6);cylinder(this.field,2.35,.28,0xe4c999,0,.1,0);for(let j=0;j<24;j++){const a=j*Math.PI/12;ball(this.field,.1,0xf7e5b4,Math.sin(a)*2.22,.29,Math.cos(a)*2.22)}box(this.field,12,3.4,.3,0x6f819e,0,1.7,-6);for(let j=0;j<8;j++)box(this.field,.16,3.2,.35,0xa5b5c7,(j-3.5)*1.5,1.6,-5.8);this.field.add(this.cameraProp);this.cameraProp.position.set(0,.05,6);box(this.cameraProp,.8,.65,.7,0x53657c,0,1.55,0);cylinder(this.cameraProp,.24,.5,0x9cc2d6,0,1.55,-.45).rotation.x=Math.PI/2;for(const x of [-.42,.42])box(this.cameraProp,.13,1.45,.13,0x76899c,x,.73,0).rotation.z=x*.3;this.flash=ball(this.cameraProp,.33,0xffeac5,0,2.05,0);this.characters(.8);for(const id of this.logic.ids){const m=mesh(this.field,new THREE.TorusGeometry(1.3,.045,6,32),mat(this.ctx.player(id)?.hex??'#e3b875'));m.rotation.x=Math.PI/2;this.rings.push(m)}this.camPos.set(0,18,23);this.camLook.set(0,.6,0)}
// 玩家搶同一個攝影台，名牌緩動跟不上收攏速度。
protected snapNamePlates(){
  return this.logic.ids.some(id=>{
    const p=this.logic.players[id]
    return Math.hypot(p.x,p.z)<=2.35
  })
}
private photoFx=0
 protected renderGame(_dt:number,now:number){if(this.started&&this.logic.round>this.photoFx){this.particles.spawnSparks(0,1.7,0,0xfff1d9,18);this.photoFx=this.logic.round}const t=now%10;this.flash.scale.setScalar(t<.3&&now>.5?2.6:1);for(const [i,id] of this.logic.ids.entries()){const p=this.logic.players[id],h=this.logic.height(id,now);this.actor(id,p.x,.05+h+(Math.hypot(p.x,p.z)<=2.35?.24:0),p.z,now);if(h>.1)this.chars.get(id)!.setAnimation('jump');const r=this.rings[i];r.visible=now-this.logic.slam[id]<.24;r.position.set(p.x,.3,p.z)}this.snapshot(now,{round:this.logic.round,stun:this.logic.stun,jump:this.logic.jump})}
protected status(id:string){return this.now<this.logic.stun[id]?'被重踏暈眩':'搶中央攝影台｜拍照倒數 '+Math.ceil(10-this.now%10)}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'第 '+Math.min(this.logic.rounds,this.logic.round+1)+'/'+this.logic.rounds+' 輪｜拍照瞬間站得越中央越高分')}

}
export default defineGame({gameId:"276-photo-platform",thumbnail:"📸",instructions:["搶中央攝影台。","按鍵跳躍，空中再按重踏使附近對手暈眩。","每10秒拍照，站台越中央得分越高。"],controller:{"type":"joystick","actionButton":"跳／重踏"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
