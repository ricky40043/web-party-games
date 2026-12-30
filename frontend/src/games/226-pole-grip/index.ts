import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {palmsOn} from '@/animations/holds'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"攀桿握放競速","先向上推搖桿回位。")}
private poles=new Map<string,THREE.Group>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.goal);for(const {p,group} of this.stationGrid(3.8,4.5)){const pole=new THREE.Group();group.add(pole);cylinder(pole,.19,8.2,0xc69a58,0,4.1,0);for(let j=0;j<=this.logic.goal;j++)cylinder(pole,.25,.055,0xe9d5a0,0,.25+j*this.logic.stepHeight,0);cylinder(pole,.65,.18,0x668b92,0,.1,0);ball(pole,.32,0xf5d273,0,8.35,0);box(pole,1.3,.72,.07,p.hex,.65,7.9,0);const c=this.character(p.id,group,.36,.2,.3);c.root.scale.setScalar(.66);c.setFacing(Math.atan2(-.36,-.3));this.poles.set(p.id,pole)}this.cameraForStations();this.camLook.y=4.1;this.camPos.y+=3;this.camPos.z+=3}
private summitFx=new Set<string>()
 protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id],c=this.chars.get(id)!;c.root.position.set(.36,.2+p.score*this.logic.stepHeight,.3);if(this.started&&p.score>=this.logic.goal&&!this.summitFx.has(id)){this.summitFx.add(id);const v=c.root.getWorldPosition(new THREE.Vector3());this.particles.spawnConfetti(v.x,v.y+1,v.z,20)}c.root.visible=true;c.root.rotation.z=this.logic.readyGrip[id]?-.14:0;c.setAnimation(now-p.last<.22?'attack':'idle');const v=this.poles.get(id)!.getWorldPosition(new THREE.Vector3()),y=c.root.getWorldPosition(new THREE.Vector3()).y;palmsOn(c,v,.19,y+.98,.95,.5);this.poles.get(id)!.rotation.z=now-p.last<.2?.015*Math.sin(now*30):0}this.snapshot(now,{ready:this.logic.readyGrip})}
protected status(id:string){return (this.logic.readyGrip[id]?'下拉＋抓握':'向上回位')+'｜'+this.logic.players[id].score+'/'+this.logic.goal+''}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'向上回位 → 下拉並按抓握｜'+this.logic.goal+'步登頂',27)}

}
export default defineGame({gameId:"226-pole-grip",thumbnail:"🧗",instructions: ({ goal }) => ["先向上推搖桿回位。","向下推搖桿並按抓握，向上爬一步。","反覆回位與抓握，"+(goal ? `先到 ${goal} 步` : "先到頂端")+"就贏。"],controller:{"type":"joystick","actionButton":"抓握下拉"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
