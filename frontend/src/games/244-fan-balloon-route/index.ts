import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"風扇氣球航線","主氣球從左向右飛行。")}
private balloon=new THREE.Group();private targets:THREE.Mesh[]=[];private fans=new Map<string,THREE.Group>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.rounds);box(this.field,14,.22,9,0xb9dce3,0,-.2,0);for(let i=0;i<9;i++)box(this.field,14,.035,.05,0xe5edef,0,.04,i-4);this.field.add(this.balloon);const m=ball(this.balloon,.7,0xe69e74,0,1.1,0);m.scale.set(1,1.3,1);for(const x of [-.3,.3])box(this.balloon,.035,.65,.035,0x766956,x,.45,0);box(this.balloon,.62,.42,.55,0xb88d5f,0,.13,0);for(const q of this.logic.targets){const m=ball(this.field,.26,q.value===3?0xf2cc66:0x89bddc);m.scale.y=1.18;m.position.set(q.x,1.1,q.z);this.targets.push(m)}for(const id of this.logic.ids){const x=this.logic.station(id);cylinder(this.field,.47,.24,0x647b91,x,.15,4);box(this.field,.1,.8,.1,0x60758c,x,.6,4);const g=new THREE.Group();this.field.add(g);g.position.set(x,1.05,4);for(let j=0;j<4;j++){const a=j*Math.PI/2;box(g,.18,.56,.08,0xbacbd4,Math.sin(a)*.3,Math.cos(a)*.3,0).rotation.z=-a}ball(g,.16,0xdeb36c);this.fans.set(id,g);const c=this.character(id,this.field,x,.06,5.1);c.root.scale.setScalar(.67);c.setFacing(Math.PI)}this.camPos.set(0,17,23);this.camLook.set(0,.6,0)}
protected renderGame(_dt:number,now:number){const b=this.logic.ball;this.balloon.position.set(b.x,.15,b.z);this.balloon.rotation.z=-b.vz*.12;this.targets.forEach((m,i)=>{const gone=this.logic.targets[i].gone;if(this.started&&m.visible&&gone){const v=m.getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y,v.z,0xffdb8a,8)}m.visible=!gone;m.position.y=1.1+.05*Math.sin(now*3+i)});for(const id of this.logic.ids){const p=this.logic.players[id],fan=this.fans.get(id)!;fan.rotation.z+=now-p.last<.3?.45:.025;this.chars.get(id)!.setAnimation(now-p.last<.2?'attack':'idle')}this.snapshot(now,{ball:b,targets:this.logic.targets,round:this.logic.round,stations:Object.fromEntries(this.logic.ids.map(id=>[id,this.logic.station(id)]))})}
 protected details() {
  const text = `全隊 ${this.logic.total} 分`
  return Object.fromEntries(this.logic.ids.map(id => [id, text]))
 }
protected status(id:string){return Math.abs(this.logic.ball.x-this.logic.station(id))<2.1?'氣球靠近｜按吹風':'等待氣球進入風扇範圍'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'第 '+(this.logic.round+1)+'/'+this.logic.rounds+' 輪｜合作得分 '+this.logic.total)}

}
export default defineGame({gameId:"244-fan-balloon-route",thumbnail:"🎐",instructions: ({ rounds }) => ["主氣球從左向右飛行。","到你的風扇範圍時按吹風調整高度。",(rounds ? `共 ${rounds} 輪，` : "")+"合作撞破小氣球，金色值3分。"],controller:{"type":"joystick","actionButton":"吹風"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
