import * as THREE from 'three'
import {defineGame,draw,three,type GameContext} from '@/sdk'
import {box,ball} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"護球木槌團戰","移動瞄準敵方持球者，按揮槌。")}
private balloons=new Map<string,THREE.Group>();private hammers=new Map<string,THREE.Group>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.carrierCount);this.arena(14,14,0xd3b88d);for(let i=0;i<32;i++){const a=i*Math.PI/16;box(this.field,.25,.65,1.05,0xa67d54,Math.sin(a)*6.4,.32,Math.cos(a)*6.4).rotation.y=a}this.characters(.8);for(const id of this.logic.ids){const c=this.chars.get(id)!,b=new THREE.Group();c.root.add(b);box(b,.035,.62,.035,0xf4edd9,0,1.7,0);const m=ball(b,.35,this.logic.teamOf[id]===0?0xe87b80:0x77b9df,0,2.18,0);m.scale.y=1.25;this.balloons.set(id,b);const h=new THREE.Group();c.root.add(h);h.position.set(.38,.7,.12);box(h,.09,.8,.09,0xa2774d,0,.32,0);box(h,.57,.3,.34,0xdab47b,0,.76,0);this.hammers.set(id,h);c.hold(h,{turn:three.HOLD_UPRIGHT,both:true})}this.camPos.set(0,18,22);this.camLook.set(0,.6,0)}
protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,.06,p.z,now);const b=this.balloons.get(id)!;if(this.started&&b.visible&&!this.logic.balloon[id]){const v=b.getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y,v.z,0xffd98a,16)}b.visible=this.logic.balloon[id];b.rotation.z=.12*Math.sin(now*3+this.logic.ids.indexOf(id));this.hammers.get(id)!.rotation.x=now-p.last<.25?-Math.sin((now-p.last)/.25*Math.PI)*1.5:0;if(now-p.hit<.18)this.spark(id,p.x,1.6,p.z,0xffcf7b,6)}this.snapshot(now,{teamOf:this.logic.teamOf,balloon:this.logic.balloon})}
protected status(id:string){return (this.logic.balloon[id]?'保護你的氣球':'護衛｜支援隊友')+'｜揮槌破敵球'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'紅隊剩 '+this.logic.remaining(0)+' 球｜藍隊剩 '+this.logic.remaining(1)+' 球')}
 protected details() {
  const g = this.logic
  const totals = g.members.map((ids, side) => (side === 0 ? '紅隊剩 ' : '藍隊剩 ') + g.remaining(side) + '/' + Math.min(g.carrierCount, ids.length) + ' 球')
  return Object.fromEntries(g.ids.map(id => [id, totals[g.teamOf[id]]]))
 }
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"239-balloon-guard",thumbnail:"🎈",instructions:["移動瞄準敵方持球者，按揮槌。","失去氣球仍可當護衛支援。","敵方氣球全部破掉即勝。"],controller:{"type":"joystick","actionButton":"揮槌"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
