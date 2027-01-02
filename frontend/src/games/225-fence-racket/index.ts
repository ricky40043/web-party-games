import { duelLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,three,type GameContext} from '@/sdk'
import {box,ball,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"網牆落彈攻防","單人搖桿瞄準網牆，發球準備好按揮拍。")}
private reticle!:THREE.Mesh;private ballPool:THREE.Mesh[]=[];private warnings:THREE.Mesh[]=[];private serve!:THREE.Mesh
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.warningMs ?? 650) / 1000);this.arena(15,12,0x738ba2);for(let x=-5.6;x<=5.6;x+=.56)box(this.field,.045,6.5,.065,0x9eb3c6,x,3.45,-3);for(let y=.25;y<=6.7;y+=.55)box(this.field,11.6,.045,.065,0x9eb3c6,0,y,-3);for(const x of [-5.9,5.9])box(this.field,.24,7,.28,0x50647e,x,3.5,-3);box(this.field,12,.25,.3,0x50647e,0,6.9,-3);box(this.field,5.2,.18,3.5,0x9ab1c5,0,.1,3.7);this.characters(.8);for(const id of this.logic.crew)this.chars.get(id)!.setRole('climb');const c=this.chars.get(this.logic.solo)!;const racket=new THREE.Group();c.root.add(racket);box(racket,.09,.75,.09,0x927252,0,.2,0);mesh(racket,new THREE.TorusGeometry(.39,.06,8,24),mat(0xe7b966),0,.9,0);c.hold(racket,{turn:three.HOLD_UPRIGHT});this.reticle=mesh(this.field,new THREE.TorusGeometry(.52,.055,8,32),mat(0x9ce6bc));for(let i=0;i<6;i++){this.ballPool.push(ball(this.field,.26,0x536278));this.warnings.push(mesh(this.field,new THREE.TorusGeometry(.75,.042,6,32),mat(0xf8cc6d)))}this.serve=ball(this.field,.25,0xf1c86b,1.1,.65,3.7);this.camPos.set(0,10,24);this.camLook.set(0,3,0)}
protected renderGame(_dt:number,now:number){const a=this.logic.players[this.logic.solo];this.actor(this.logic.solo,0,.2,3.7,now);this.reticle.position.set(a.x,3.5-a.z,-2.88);this.serve.visible=this.logic.available(now);for(const id of this.logic.crew){const p=this.logic.players[id];this.actor(id,p.x,p.out?Math.max(0,3.5-p.z-(now-p.hit)*5):3.5-p.z,-2.6,now)}this.ballPool.forEach((m,i)=>{const q=this.logic.shots[i],w=this.warnings[i];m.visible=w.visible=!!q;if(q){const f=Math.min(1,Math.max(0,(now-q.start)/(q.at-q.start)));m.position.set(q.x*f,.8+(3.5-q.z-.8)*f+Math.sin(f*Math.PI)*1.2,3.7-f*6.7);w.position.set(q.x,3.5-q.z,-2.85);w.scale.setScalar(.75+f*.25)}});this.snapshot(now,{solo:this.logic.solo,shots:this.logic.shots,available:this.logic.available(now)})}
protected status(id:string){return id===this.logic.solo?this.logic.available()?'發球準備好｜揮拍！':'等待發球':this.logic.players[id].out?'已淘汰':'在網牆移動｜躲黃色落點'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'逃生隊剩 '+this.logic.crew.filter(id=>!this.logic.players[id].out).length+' 人｜黃色圈預告落點')}
 protected details() { return duelLabels(this.logic, '揮拍手', '逃生隊') }
protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"225-fence-racket",thumbnail:"🎾",instructions:["單人搖桿瞄準網牆，發球準備好按揮拍。","其他玩家上下左右攀移，避開黃色落點。","一次命中淘汰；至少一人存活則隊伍勝。"],controller:{"type":"joystick","actionButton":"揮拍"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
