import { duelLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"旋轉膠囊抓取","攻方上下調整抓取半徑並落爪。")}
private wheel=new THREE.Group();private claw=new THREE.Group();private capsules=new Map<string,THREE.Group>();private decoys:THREE.Mesh[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.dropMs ?? 450) / 1000);cylinder(this.field,5.3,.4,0x778ea5,0,-.2,0);this.field.add(this.wheel);for(let j=0;j<24;j++){const a=j*Math.PI/12;box(this.wheel,.12,.04,4.8,0xb6c4cb,Math.sin(a)*2.4,.03,Math.cos(a)*2.4).rotation.y=a}for(const id of this.logic.crew){const g=new THREE.Group();this.field.add(g);ball(g,.56,this.ctx.player(id)?.hex??'#e9b976',0,.6,0).scale.y=.8;this.character(id,g,0,1.02,0).root.scale.setScalar(.57);this.capsules.set(id,g)}for(const _ of this.logic.decoys)this.decoys.push(ball(this.field,.55,0xc6b78c,0,.56,0));this.field.add(this.claw);cylinder(this.claw,.06,3.2,0x728599,0,2,0);box(this.claw,.75,.22,.75,0x9aabb7,0,.6,0);for(const x of [-.42,.42])box(this.claw,.12,.65,.13,0xe1bb76,x,.25,0);box(this.field,.23,5,.23,0x687e92,0,2.5,6);box(this.field,.23,.23,6.2,0x687e92,0,5,3);this.character(this.logic.solo,this.field,3.7,.1,6).root.scale.setScalar(.75);this.camPos.set(0,20,23);this.camLook.set(0,.8,0)}
protected renderGame(_dt:number,now:number){this.wheel.rotation.y=this.logic.angle;for(const id of this.logic.crew){const p=this.logic.players[id],q=this.logic.pos(id),g=this.capsules.get(id)!;if(this.started&&g.visible&&p.out){const v=g.getWorldPosition(new THREE.Vector3());this.particles.spawnConfetti(v.x,v.y+.5,v.z,14)}g.visible=!p.out;g.position.set(q.x,this.logic.height(id,now),q.z)}this.decoys.forEach((m,i)=>{const q=this.logic.decoys[i];m.visible=!q.gone;m.position.set(Math.sin(q.a+this.logic.angle)*q.r,.56,Math.cos(q.a+this.logic.angle)*q.r)});this.claw.position.set(0,this.logic.done?2.5:Math.min(1,Math.max(0,this.logic.dropAt-now)/this.logic.dropMs)*2.5,this.logic.done?this.logic.radius:this.logic.grabRadius);this.snapshot(now,{solo:this.logic.solo,angle:this.logic.angle,radius:this.logic.radius,dropAt:this.logic.dropAt,done:this.logic.done,slots:this.logic.slots,jump:this.logic.jump})}
protected status(id:string){return id===this.logic.solo?'上下調整抓取半徑｜按鍵落爪':this.logic.players[id].out?'被捕獲':'旋轉經過吊爪時跳開'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'旋轉膠囊｜辨認玩家與干擾物｜抓取有延遲')}
 protected details() { return duelLabels(this.logic, '攻方', '逃生方') }
 protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"289-carousel-claw",thumbnail:"🕹️",instructions:["攻方上下調整抓取半徑並落爪。","逃生方看準吊爪跳開；抓錯干擾物浪費時間。","抓到全員攻方勝。"],controller:{"type":"joystick","actionButton":"抓取／跳開"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
