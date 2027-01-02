import { soloLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball} from '@/sdk/expansion-round'
import {Logic} from './logic'
class Game extends ExpansionRound{
 private logic!:Logic;private cubes=new Map<string,THREE.Group>()
 constructor(ctx:GameContext){super(ctx,'巨方塊圍捕戰','小方塊躲避｜巨方塊翻滾壓住')}
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.soloStepMs ?? 190) / 1000);for(let y=0;y<12;y++)for(let x=0;x<12;x++)box(this.field,.96,.22,.96,(x+y)%2?0x7283a6:0xb3c8df,x-5.5,-.11,5.5-y);for(const p of this.ctx.players){const small=p.id===this.logic.solo,size=small?1:2,g=new THREE.Group();this.field.add(g);box(g,size*.89,size*.89,size*.89,p.hex,0,size*.45,0);for(const x of [-1,1])ball(g,size*.08,0xffffff,x*size*.2,size*.53,size*.46);this.character(p.id,g,0,size*.88,0).root.scale.setScalar(small?.45:.65);this.cubes.set(p.id,g)}this.camPos.set(0,20,18);this.camLook.set(0,0,0)}
 protected begin(){for(const id of this.logic.ids)this.prompt(id,id===this.logic.solo?'小方塊：躲開巨方塊':'巨方塊：合作圍捕小方塊')}
 protected reconnect(id:string){this.prompt(id,id===this.logic.solo?'小方塊：躲開巨方塊':'巨方塊：合作圍捕小方塊')}
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.axis(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y))}
 protected simulate(dt:number,now:number){this.logic.step(dt,now)}
 protected disconnect(id:string){this.logic.axis(id,0,0)}
 protected renderGame(_dt:number,now:number){for(const [id,g] of this.cubes){const p=this.logic.players[id],small=id===this.logic.solo,size=small?1:2,t=Math.max(0,Math.min(1,(now-p.last)/(small?.16:.5))),x=p.px+(p.x-p.px)*t,y=p.py+(p.y-p.py)*t;g.position.set(x-6+size/2,Math.sin(t*Math.PI)*size*.13,6-y-size/2);g.rotation.z=(p.x-p.px?Math.sign(p.x-p.px):0)*Math.sin(t*Math.PI)*.35;g.rotation.x=(p.y-p.py?Math.sign(p.y-p.py):0)*Math.sin(t*Math.PI)*.35;g.visible=!(small&&this.logic.caught);if(t<1)this.faceMove(this.chars.get(id)!,p.x-p.px,p.py-p.y)}this.engine.canvas.dataset.previewCube=JSON.stringify({players:this.logic.ids.map(id=>({...this.logic.players[id],id})),solo:this.logic.solo})}
 protected details() { return soloLabels(this.logic, !this.logic.caught, '小方塊', '巨方塊隊') }
 protected scores(){return this.logic.scores()}protected teams(){return this.logic.teamOf}protected isOver(){return this.logic.over()||super.isOver()}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'小方塊 '+(this.ctx.player(this.logic.solo)?.name??'')+' ｜ 30秒逃生')}
}
export default defineGame({gameId:"169-cube-chase",thumbnail:"🧊",instructions:["單人操縱小方塊，每次移動一格，30秒不被壓到即勝。","其他人操縱2×2巨方塊，每次翻兩格，互相合作封路。","大方塊翻入小方塊所在格即勝，大方塊彼此不能重疊。"],controller:{"type":"joystick"},scoring:{unit:"勝負"},create:ctx=>new Game(ctx)})
