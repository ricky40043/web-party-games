import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
/** 紅隊站 z>0（靠近鏡頭）、藍隊站 z<0；石台顏色要和規則的分界一致 */
const TEAM_STONE=[0xd9606c,0x5b8fdc]
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"熔岩雙隊旋臂跳躍","只可在己方半圓石台移動。")}
private arm=new THREE.Group();private platforms:THREE.Group[]=[];private lava!:THREE.Mesh
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.rotationPercent);this.lava=box(this.field,15,.22,15,0xd47d58,0,-1.2,0);for(let s=0;s<2;s++){const g=new THREE.Group();this.field.add(g);for(let i=0;i<12;i++){const a=(i+.5)*Math.PI/12-Math.PI/2+s*Math.PI;for(let r=2.2;r<=5.1;r+=.58){const m=box(g,.55,.42,.66,TEAM_STONE[s],Math.sin(a)*r,-.22,Math.cos(a)*r);m.rotation.y=a}}this.platforms.push(g)}cylinder(this.field,.83,1.8,0x637386,0,.12,0);this.field.add(this.arm);box(this.arm,.36,.32,11.3,0x9ba6ae,0,.54,0);for(let j=-8;j<=8;j++){const m=mesh(this.arm,new THREE.ConeGeometry(.13,.32,6),mat(0xe9c27d),0,.86,j*.65);m.rotation.z=Math.PI/4}this.characters(.77);this.camPos.set(0,20,23);this.camLook.set(0,.2,0)}
protected renderGame(_dt:number,now:number){this.arm.rotation.y=this.logic.angle;this.lava.position.y=-1.2+.07*Math.sin(now*3);this.platforms.forEach(g=>g.rotation.y=0);for(const id of this.logic.ids){const p=this.logic.players[id],h=this.logic.height(id,now);this.actor(id,p.x,p.out?-Math.min(2.4,(now-p.hit)*3):.05+h,p.z,now);if(h>.1&&!p.out)this.chars.get(id)!.setAnimation('jump')}this.snapshot(now,{angle:this.logic.angle,jump:this.logic.jump,teamOf:this.logic.teamOf})}
protected status(id:string){return this.logic.players[id].out?'已淘汰':'看準旋臂跳躍｜不可離開己方石台'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'紅隊 '+this.logic.members[0].filter(id=>!this.logic.players[id].out).length+' 人｜藍隊 '+this.logic.members[1].filter(id=>!this.logic.players[id].out).length+' 人｜旋臂持續加速',27)}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"272-lava-team-turnstile",thumbnail:"🌋",instructions:["只可在己方半圓石台移動。","旋臂越轉越快，按跳躍越過。","撞臂或跌落淘汰，最後有存活者隊勝。"],controller:{"type":"joystick","actionButton":"跳躍"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
