import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"雙隊冰槽雪橇競速","前三秒連按推車。")}
protected keepsFraming=true
private rigs:{track:THREE.Mesh[];sled:THREE.Group;boosts:THREE.Mesh[];walls:THREE.Mesh[]}[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.finishDistance);for(let s=0;s<2;s++){const root=new THREE.Group();root.position.x=s===0?-4.8:4.8;this.field.add(root);box(root,8.7,.28,13,0xc2dce3,0,-.2,0);const track:THREE.Mesh[]=[],walls:THREE.Mesh[]=[],boosts:THREE.Mesh[]=[];for(let j=0;j<28;j++){track.push(box(root,3.65,.16,.51,0xa8cddc));for(const x of [-1.9,1.9])walls.push(box(root,.11,.25,.5,0xe4eef0,x,.1,0))}for(let i=0;i<3;i++)boosts.push(box(root,1.55,.055,.55,0xf1c866));const sled=new THREE.Group();root.add(sled);const hull=ball(sled,.8,s===0?0xe28c7c:0x82b9dd,0,.33,0);hull.scale.set(.68,.44,1.45);for(const x of [-.4,.4])box(sled,.09,.11,1.8,0x62778d,x,.09,0);for(const [i,id] of this.logic.members[s].entries()){const c=this.character(id,sled,(i%2-.5)*.42,.45,(Math.floor(i/2)-.5)*.7);c.root.scale.setScalar(.52);c.setFacing(Math.PI)};this.rigs.push({track,sled,boosts,walls})}this.camPos.set(0,19,24);this.camLook.set(0,.5,0)}
private snowAt=[-Infinity,-Infinity]
 protected renderGame(_dt:number,now:number){for(let s=0;s<2;s++){const q=this.logic.sleds[s],r=this.rigs[s],c=this.logic.curve(q.distance);r.track.forEach((m,i)=>{const d=q.distance+(i-8)*.5,x=this.logic.curve(d)-c,z=2-(i-8)*.5;m.position.set(x,.04,z);for(let j=0;j<2;j++){const w=r.walls[i*2+j];w.position.set(x+(j===0?-1.85:1.85),.2,z);w.visible=Math.floor(d/12)%3!==1}});r.boosts.forEach((m,i)=>{const d=this.logic.boostDistances[i]-q.distance;m.visible=d>=-4&&d<=10;m.position.set(this.logic.curve(q.distance+d)-c,.145,2-d)});r.sled.position.set(q.x,q.out?-1:.13,2);if(this.started&&!q.out&&q.speed>1&&now-this.snowAt[s]>.22){this.snowAt[s]=now;const v=r.sled.getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y,v.z+.4,0xe1f7ff,3)}r.sled.rotation.z=q.out?.9:-q.x*.06;r.sled.rotation.y=Math.atan((this.logic.curve(q.distance+1)-c));for(const id of this.logic.members[s])this.chars.get(id)!.setAnimation(now<3&&now-this.logic.players[id].last<.2?'attack':'idle')}this.snapshot(now,{sleds:this.logic.sleds,teamOf:this.logic.teamOf})}
protected status(id:string){const q=this.logic.sleds[this.logic.teamOf[id]];return q.out?'滑出賽道淘汰':this.now<3?'連按推車起跑':'速度 '+q.speed.toFixed(1)+'｜'+Math.round(q.distance)+'/'+this.logic.finishDistance+'米'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'紅隊 '+Math.round(this.logic.sleds[0].distance)+'m｜藍隊 '+Math.round(this.logic.sleds[1].distance)+'m｜'+(this.now<3?'推車！':'合力轉向'))}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"264-duo-ice-sled",thumbnail:"🛷",instructions:["前三秒連按推車。","隊友合力左右轉向，上推加速下推減速；踩加速板。","滑出賽道淘汰，先到指定終點獲勝。"],controller:{"type":"joystick","actionButton":"起跑推車"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
