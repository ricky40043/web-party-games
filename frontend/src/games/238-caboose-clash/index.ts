import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"列車尾節攻防","移動並面向對手，按伸拳。")}
private trains=new Map<string,{root:THREE.Group;cars:THREE.Group[];glove:THREE.Mesh}>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.startingHealth);this.arena(14,14,0x93a5ad);for(let j=-5;j<=5;j++){box(this.field,.09,.035,12,0x687d8e,j,.03,0);box(this.field,12,.03,.07,0xb2bdc1,0,.03,j)}for(const id of this.logic.ids){const root=new THREE.Group();this.field.add(root);const color=this.ctx.player(id)?.hex??'#9ac4b4';box(root,.75,.46,.78,color,0,.44,0);box(root,.55,.48,.43,0xd2e1e6,0,.82,-.15);cylinder(root,.105,.3,0x52667d,0,.81,.28);const cars:THREE.Group[]=[];for(let j=0;j<this.logic.startingHealth;j++){const car=new THREE.Group();root.add(car);car.position.z=-.55-j*.4;box(car,.57,.3,.36,color,0,.36,0);for(const x of [-.32,.32]){const w=cylinder(car,.15,.08,0x41536a,x,.19,0);w.rotation.z=Math.PI/2}cars.push(car)}const glove=ball(root,.27,0xe89477,0,.64,.6);const c=this.character(id,root,0,.7,0);c.root.scale.setScalar(.45);c.setFacing(0);this.trains.set(id,{root,cars,glove})}this.camPos.set(0,20,23);this.camLook.set(0,.4,0)}
protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id],r=this.trains.get(id)!;r.root.position.set(p.x,.03,p.z);r.root.rotation.y=Math.atan2(p.fx,p.fz);r.root.visible=!p.out;r.cars.forEach((m,i)=>{const show=i<p.hp;if(this.started&&m.visible&&!show){const v=m.getWorldPosition(new THREE.Vector3());this.particles.spawnDust(v.x,v.y,v.z,5);this.particles.spawnSparks(v.x,v.y,v.z,0xffb477,8)}m.visible=show});r.glove.position.z=.58+(now-p.last<.22?Math.sin((now-p.last)/.22*Math.PI)*.65:0);this.chars.get(id)!.setAnimation(now-p.hit<.2?'hit':now-p.last<.2?'attack':'idle')}this.snapshot(now,{teamOf:this.logic.teamOf,stun:this.logic.stun})}
protected status(id:string){return this.logic.players[id].out?'已淘汰':'剩 '+this.logic.players[id].hp+' 節｜攻擊敵方尾節'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'尾節受擊扣一節｜車頭受擊暈眩｜注意友軍',26)}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"238-caboose-clash",thumbnail:"🚂",instructions: ({ startingHealth }) => ["移動並面向對手，按伸拳。","車頭受擊只暈眩，尾節受擊扣一節；友軍也會受擊。",(startingHealth ? `每人 ${startingHealth} 節，` : "")+"車節掉光就淘汰。"],controller:{"type":"joystick","actionButton":"伸拳"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
