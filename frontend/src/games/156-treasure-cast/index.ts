import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder} from '@/sdk/expansion-round'
import {Logic} from './logic'
class Game extends ExpansionRound{
 private logic!:Logic;private floats:THREE.Group[]=[];private rigs=new Map<string,{rope:THREE.Mesh;hook:THREE.Mesh;marker:THREE.Mesh}>()
 constructor(ctx:GameContext){super(ctx,'海上拋繩淘寶','選擇三列｜拋繩｜連打收回')}
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.reelPresses);const w=this.logic.width,mid=(w-4)/2;box(this.field,w+7,.35,17,0x209cc4,mid,-.21,-4);box(this.field,w+4,.5,3.7,0xb98a58,mid,.03,2);for(let k=0;k<=6;k++)cylinder(this.field,.16,1.1,0x7c5637,mid+(k-3)*(w+3.6)/6,.35,.3);for(let j=0;j<3;j++)box(this.field,w+4,.04,.04,0x8ee1ee,mid,.025,-1-j*3)
 for(let j=0;j<3;j++){const g=new THREE.Group();this.field.add(g);cylinder(g,.4,.16,0xfbbf24,0,.12,0);box(g,.72,.48,.54,0xb77932,0,.32,0);ball(g,.28,0xf3d578,0,.4,0);g.scale.setScalar(1.45);this.floats.push(g)}
 for(const p of this.ctx.players){const s=this.logic.players[p.id];this.character(p.id,this.field,s.x,.3,2.4).setFacing(Math.PI);const rope=box(this.field,.055,.055,1,p.hex,s.x,.48,0),hook=ball(this.field,.20,0xf1f5f9,s.x,.25,0),marker=box(this.field,.8,.05,.8,p.hex,s.x,.035,0);this.rigs.set(p.id,{rope,hook,marker})}this.camPos.set(mid,27,23);this.camLook.set(mid,0,-3)}
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.axis(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y));if(i.inputType==='press'&&this.logic.press(i.playerId,this.now)){this.ctx.audio.tick();const r=this.rigs.get(i.playerId);if(r){const v=r.hook.getWorldPosition(new THREE.Vector3());this.spark(i.playerId,v.x,v.y,v.z,0xa5e9f4,4)}this.prompt(i.playerId,'拋繩／收線',String(this.logic.players[i.playerId].score))}}
 protected simulate(dt:number,now:number){const before=Object.fromEntries(Object.entries(this.logic.players).map(([id,p])=>[id,p.score]));this.logic.step(dt,now);for(const [id,p] of Object.entries(this.logic.players)){if(p.score>(before[id]??0)){const r=this.rigs.get(id);if(r){const v=r.hook.getWorldPosition(new THREE.Vector3());this.spark(id,v.x,v.y+.3,v.z,0xffd76e,10)}}}}
 protected renderGame(_dt:number,now:number){this.logic.items.forEach((v,i)=>{const g=this.floats[i];g.position.set(v.x,.12+Math.sin(now*5+i)*.07,-1-i*3);g.children.forEach((c,j)=>c.visible=j===(v.value===1?0:v.value===10?1:2))})
 for(const [id,r] of this.rigs){const p=this.logic.players[id],z=-1-p.row*3,f=p.phase==='idle'?0:p.phase==='cast'?Math.max(0,Math.min(1,1-(p.at-now)/.65)):1-p.reel/this.logic.reelPresses,tip=2.4+(z-2.4)*f;r.hook.position.set(p.x,.35,tip);r.rope.position.set(p.x,.48,(2.4+tip)/2);r.rope.scale.z=Math.max(.001,Math.abs(2.4-tip));r.marker.position.set(p.x,.04,z);r.marker.visible=p.phase==='idle';this.chars.get(id)!.setAnimation(p.phase==='idle'?'idle':'attack')}
 this.engine.canvas.dataset.previewCast=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),items:this.logic.items,now})}
 protected scores(){return this.logic.scores()}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'金幣1｜錢袋5｜寶箱10｜收回才得分',960,126,28,'#fef08a')}
}
export default defineGame({gameId:"156-treasure-cast",thumbnail:"🎣",instructions:["上下搖桿選擇近、中、遠三列，按鍵拋繩。","拋繩落到漂浮物旁才能抓住；接著連按收回，金幣1、錢袋5、寶箱10。","60秒截止，未收回的不計分。"],controller:{"type":"joystick","actionButton":"拋繩／收線"},scoring:{unit:"金幣"},create:ctx=>new Game(ctx)})
