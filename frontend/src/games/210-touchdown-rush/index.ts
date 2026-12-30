import { duelLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"達陣衝鋒攻防","持球手達陣｜防守隊定向撲擒")}
 private football!:THREE.Mesh;private posts=new THREE.Group()
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.boostCount);this.arena(14,14,0x69a87a);for(let i=0;i<6;i++)box(this.field,11.8,.03,1.9,i%2?0x76b689:0x64a47a,0,.024,i*2-5);box(this.field,11.8,.05,.8,0xf0c866,0,.06,-6);for(let i=0;i<7;i++)box(this.field,11.8,.025,.07,0xf4f0db,0,.065,i*1.85-5.5);for(const x of [-5.9,5.9])box(this.field,.07,.03,12.6,0xffffff,x,.065,0);this.field.add(this.posts);this.posts.position.z=-6.45;for(const x of [-2.7,2.7])cylinder(this.posts,.07,3,0xf1cf68,x,1.5,0);box(this.posts,5.5,.10,.10,0xf1cf68,0,1.4,0);this.characters(.83);const c=this.chars.get(this.logic.solo)!;this.football=ball(c.gear,.21,0xa76842,.35,.68,.15);this.football.scale.set(.68,1.25,.68);box(c.gear,.07,.15,.025,0xf3e7d0,.35,.69,.30);this.camPos.set(0,18,22);this.camLook.set(0,.4,0)}
 protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id],tackling=id!==this.logic.solo&&now<this.logic.tackle[id],stun=id!==this.logic.solo&&now<this.logic.recover[id]&&!tackling;this.actor(id,p.x,tackling?.21:.04,p.z,now);const c=this.chars.get(id)!;c.root.rotation.x=tackling?1.05:stun?.55:0;if(tackling)c.setAnimation('attack');else if(stun)c.setAnimation('hit');if(id===this.logic.solo&&now<this.logic.boostUntil){this.spark(id,p.x,.2,p.z,0xf9cf69,3);c.setAnimation('run')}}this.football.rotation.z=.12*Math.sin(now*9);this.snapshot(now,{solo:this.logic.solo,boosts:this.logic.boosts,boostUntil:this.logic.boostUntil,tackle:this.logic.tackle,recover:this.logic.recover})}
 protected status(id:string){return id===this.logic.solo?'持球｜剩餘 '+this.logic.boosts+' 次衝刺':this.now<this.logic.recover[id]?'撲擒冷卻中':'瞄準持球手｜按撲擒'}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'黃色區域為達陣線｜持球手剩 '+this.logic.boosts+' 次衝刺')}
 protected details() { return duelLabels(this.logic, '持球手', '防守隊') }
 protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"210-touchdown-rush",thumbnail:"🏈",instructions:["持球手跑向另一端黃色達陣區，有限次衝刺可加速。","防守者移動並朝向持球手，按撲擒向前飛撲；撲空後短暫不能移動。","成功達陣持球手勝；被擒或超時防守隊勝。"],controller:{"type":"joystick","actionButton":"衝刺／撲擒"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
