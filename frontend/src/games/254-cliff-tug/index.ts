import { duelLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {ropePins} from '@/animations/holds'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"峽谷一對多拔河","搖桿連續旋轉累積拉力。")}
private rope!:THREE.Mesh;private marker!:THREE.Mesh;private suit=new THREE.Group();private bars:THREE.Mesh[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.winDistance ?? 38) / 10);box(this.field,5.4,.85,8,0xa89176,-5.05,-.4,0);box(this.field,5.4,.85,8,0xa89176,5.05,-.4,0);box(this.field,4.6,.2,8,0x4c6379,0,-2.4,0);for(let i=0;i<9;i++){const x=(i-4)*.9;box(this.field,.055,.04,.8,i===4?0xf6d27c:0xa3adb5,x,-.02,2.4)}this.rope=cylinder(this.field,.065,12,0xd9b778,0,.85,0);this.rope.rotation.z=Math.PI/2;this.marker=ball(this.field,.18,0xe68777,0,.85,0);this.field.add(this.suit);box(this.suit,1.2,.9,.75,0x61778e,0,.6,0);for(const z of [-.52,.52])box(this.suit,.58,.36,.4,0x95aebf,0,.8,z);this.character(this.logic.solo,this.suit,0,.55,.3).root.scale.setScalar(.8);for(const id of this.logic.crew)this.character(id).root.scale.setScalar(.75);for(const x of [-5,5])this.bars.push(box(this.field,2,.15,.18,0xf1c76e,x,.12,3));this.camPos.set(0,14,23);this.camLook.set(0,.3,0)}
protected renderGame(_dt:number,now:number){const x=-this.logic.pull*.8;this.rope.position.x=x;this.marker.position.x=x;this.suit.position.set(-4.5+x,.03,0);this.suit.rotation.z=.07*Math.sin(now*11)*this.logic.power[this.logic.solo];const soloCh=this.chars.get(this.logic.solo)!;soloCh.setFacing(Math.PI/2);soloCh.stepUp(.98,.55);soloCh.pin(ropePins(new THREE.Vector3(-3.95+x,.98,0),new THREE.Vector3(6,.85,0)));soloCh.setAnimation(this.logic.power[this.logic.solo]>.2?'swing':'idle',1.6);for(const [i,id] of this.logic.crew.entries()){const c=this.chars.get(id)!;c.setFacing(-Math.PI/2);const gap=this.logic.crew.length>4?.62:.85;c.root.position.set(3.1+x+i*gap,.05,-.4);c.pin(ropePins(new THREE.Vector3(2.75+x+i*gap,.85,0),new THREE.Vector3(-6,.85,0)));c.setAnimation(this.logic.power[id]>.2?'swing':'idle',1.6)}const crew=this.logic.crew.reduce((n,id)=>n+this.logic.power[id],0)/this.logic.crew.length;this.bars[0].scale.x=.08+this.logic.power[this.logic.solo]/3;this.bars[1].scale.x=.08+crew/3;this.snapshot(now,{solo:this.logic.solo,pull:this.logic.pull,power:this.logic.power})}
protected status(id:string){return (id===this.logic.solo?'機甲單人':'多人隊')+'｜持續完整轉動搖桿'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'旋轉搖桿累積拉力｜繩標 '+this.logic.pull.toFixed(1)+'｜時間到未越界平手',27)}
 protected details() { return duelLabels(this.logic, '單人隊', '多人隊') }
 protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"254-cliff-tug",thumbnail:"🪢",instructions:["搖桿連續旋轉累積拉力。","單人與多人平均拉力對抗，繩標越界勝。","20秒未越界平手。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
