import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"旋轉紅區陷落","搖桿移動於環形平台。")}
private panels:THREE.Group[]=[];private floors:THREE.Mesh[][]=[];private lamps:THREE.Mesh[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.rounds);cylinder(this.field,6,.32,0x364962,0,-.8,0);for(let q=0;q<4;q++){const group=new THREE.Group();this.field.add(group);this.panels.push(group);const tiles:THREE.Mesh[]=[];for(let j=0;j<10;j++)for(let k=0;k<5;k++){const a=(q+(j+.5)/10)*Math.PI/2,r=1.4+k*.88;const m=box(group,.65,.24,.84,0x8cabb9,Math.sin(a)*r,-.1,Math.cos(a)*r);m.rotation.y=a;tiles.push(m)}this.floors.push(tiles)}cylinder(this.field,1.05,1.25,0x64788d,0,.6,0);for(let j=0;j<5;j++)this.lamps.push(ball(this.field,.14,0xf7d26e,(j-2)*.35,1.35,0));this.characters(.75);this.camPos.set(0,21,23);this.camLook.set(0,.3,0)}
protected renderGame(_dt:number,now:number){const red=this.logic.danger(now),t=now-this.logic.round*12;for(let q=0;q<4;q++){this.panels[q].position.y=this.logic.settled&&red.includes(q)?-Math.min(2,(t-11)*3):0;this.floors[q].forEach(m=>(m.material as THREE.MeshStandardMaterial).color.setHex(red.includes(q)?0xe46d66:0x8cabb9))}this.lamps.forEach((m,i)=>m.visible=t<6||i<Math.ceil(11-t));for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,p.out?-Math.min(2,(now-p.hit)*3):.06,p.z,now)}this.snapshot(now,{round:this.logic.round,danger:red,settled:this.logic.settled})}
protected status(id:string){return this.logic.players[id].out?'已淘汰':'遠離旋轉紅區｜'+Math.max(0,Math.ceil(11-(this.now-this.logic.round*12)))+'秒'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'第 '+(this.logic.round+1)+'/'+this.logic.rounds+' 輪｜'+(this.logic.settled?'陷落！':this.now-this.logic.round*12>=6?'倒數 '+Math.ceil(11-(this.now-this.logic.round*12)):'留意紅區'))}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"240-quadrant-trap",thumbnail:"🟥",instructions: ({ rounds }) => ["搖桿移動於環形平台。","紅區旋轉，倒數結束時站在紅區者淘汰。",(rounds ? `共 ${rounds} 輪，` : "")+"最後一輪有兩個紅區，存活比例高的隊伍贏。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
