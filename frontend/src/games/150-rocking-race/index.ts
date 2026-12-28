import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,mesh,mat,cylinder} from '@/sdk/expansion-round'
import {pinOn} from '@/animations/core/limb-pin'
import {barPins} from '@/animations/holds'
import {RockLogic,FINISH,PANELS} from './logic'
const pose=(d:number,lane:number)=>{const t=d/FINISH*2*Math.PI,a=8+lane*.64,b=4.8+lane*.64;return {x:a*Math.sin(t),z:b*Math.cos(t),angle:Math.atan2(a*Math.cos(t),-b*Math.sin(t))}}
class Game extends ExpansionRound{
 private logic!:RockLogic;private rigs=new Map<string,{grip:THREE.Object3D;root:THREE.Group;horse:THREE.Group;meter:THREE.Mesh;lane:number}>();private finishAt:number|null=null
 constructor(ctx:GameContext){super(ctx,'木馬耐力競速','左右交替｜體力不足時休息')}
 protected setup(){this.logic=new RockLogic(this.ctx.players.map(p=>p.id),this.ctx.duration,this.ctx.options?.topSpeed);const n=this.ctx.players.length;box(this.field,27,.35,21,0x73966a,0,-.2,0)
 for(const [i,p] of this.ctx.players.entries()){const lane=i-(n-1)/2;for(let k=0;k<72;k++){const d=k*FINISH/72,q=pose(d,lane),tile=box(this.field,.59,.06,.8,0xb38a61,q.x,.03,q.z);tile.rotation.y=q.angle}for(const panel of PANELS){const q=pose(panel.at,lane),m=box(this.field,.62,.09,.8,panel.boost?0xf59e0b:0x60a5fa,q.x,.08,q.z);m.rotation.y=q.angle}
 const root=new THREE.Group();this.field.add(root);const horse=new THREE.Group();root.add(horse);const body=ball(horse,.52,0xb98653,0,.67,0);body.scale.set(.65,.75,1.4);box(horse,.32,.72,.34,0xb98653,0,.87,.46);const head=ball(horse,.36,0xc69b70,0,1.28,.58);head.scale.set(.75,.86,1.24);for(const x of [-.18,.18]){ball(horse,.04,0x1e293b,x,1.38,.78);cylinder(horse,.065,.4,0x795739,x,.34,.39);cylinder(horse,.065,.4,0x795739,x,.34,-.39)}const rocker=mesh(horse,new THREE.TorusGeometry(.55,.08,6,20,Math.PI*.8),mat(0x704a31),0,.35,0);rocker.rotation.set(0,Math.PI/2,Math.PI*1.1);const bar=cylinder(horse,.045,.66,0x5b3a24,0,1.3,.34);bar.rotation.z=Math.PI/2;const grip=new THREE.Object3D();horse.add(grip);grip.position.set(0,1.3,.34);const c=this.character(p.id,horse,0,.93,-.04);c.root.scale.setScalar(.55);c.setFacing(0);const meter=box(root,.76,.13,.13,0x86efac,0,2.15,0);this.rigs.set(p.id,{grip,root,horse,meter,lane})}
 this.camPos.set(0,29,28);this.camLook.set(0,0,0)}
 protected play(i:PlayerInput){if(i.inputType==='press'&&this.finishAt===null&&this.logic.press(i.playerId,i.inputData?.id,this.now)){this.ctx.audio.tick();this.prompt(i.playerId,'體力 '+Math.round(this.logic.players[i.playerId].stamina)+'%')}}
 protected simulate(dt:number,now:number){if(this.finishAt!==null)return;this.logic.step(dt,now);if(this.logic.over(now)){this.finishAt=now;this.ctx.sendToPlayers({locked:true,prompt:'比賽結束'})}}
 protected renderGame(_dt:number,now:number){for(const [id,r] of this.rigs){const p=this.logic.players[id],q=pose(p.distance,r.lane);r.root.position.set(q.x,.04,q.z);r.root.rotation.y=q.angle;r.horse.rotation.x=Math.sin(now*(4+p.speed))*.12*Math.min(1,p.speed/4);r.meter.scale.x=Math.max(.025,p.stamina/100);(r.meter.material as THREE.MeshStandardMaterial).color.setHex(p.exhausted?0xef4444:0x86efac);const c=this.chars.get(id)!;c.setAnimation(p.exhausted?'hit':'idle');c.pin({...barPins(r.grip,.24),hips:pinOn(r.horse,{x:0,y:1.1,z:-.14}).at,leftFoot:pinOn(r.horse,{x:.36,y:.62,z:.12}),rightFoot:pinOn(r.horse,{x:-.36,y:.62,z:.12})})}
 this.engine.canvas.dataset.previewRock=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),now})}
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>[p.id,this.logic.players[p.id].distance.toFixed(1)+' m']))}
 protected isOver(){return this.finishAt!==null&&this.now-this.finishAt>=.8}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'橙色加速｜藍色減速｜注意體力',960,126,28,'#fef08a')}
}
export default defineGame({gameId:'150-rocking-race',thumbnail:'🐎',instructions:['左右按鍵交替驅動木馬，同鍵連打無效。','體力耗盡會減速，停按休息恢復；橙色板加速，藍色板減速。','率先抵達120m勝，45秒無人完賽則平手。'],controller:{type:'multi-button',buttons:[{id:'left',label:'左'},{id:'right',label:'右'}]},scoring:{unit:'競速分'},create:ctx=>new Game(ctx)})
