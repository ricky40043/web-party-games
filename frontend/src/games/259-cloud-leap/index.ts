import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"雲端彈跳登高","搖桿左右移動，按鍵跳躍。")}
private rigs=new Map<string,{platforms:THREE.Group[];character:THREE.Group;meter:THREE.Mesh}>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.jumpPower ?? 78) / 10);for(const {p,group} of this.stationGrid(5.2,6.4)){const sky=new THREE.Group();group.add(sky);sky.scale.setScalar(.52);box(sky,8.8,.12,8,0xb7d4e1,0,.05,-.5);const platforms:THREE.Group[]=[];for(const q of this.logic.platforms){const g=new THREE.Group();sky.add(g);if(q.wing){const m=box(g,1.5,.24,.9,0x8a9db4);m.rotation.z=.08;for(const x of [-1,1])box(g,.62,.12,.55,0xe4ca8c,x,.18,0)}else{for(let j=0;j<3;j++){const m=ball(g,.53,0xe2ebed,(j-1)*.54,.0,0);m.scale.set(1,.43,1)}}platforms.push(g)}const c=this.character(p.id,sky);c.root.scale.setScalar(.83);const meter=box(sky,.13,1,.13,0x78cdb2,3.9,1.1,1.2);this.rigs.set(p.id,{platforms,character:c.root,meter})}this.cameraForStations();this.camLook.y+=.8}
protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id],r=this.rigs.get(id)!,h=this.logic.height[id],base=Math.max(0,h-2);r.platforms.forEach((g,i)=>{const q=this.logic.platforms[i],y=q.h-base;g.visible=y>=-1&&y<=9;g.position.set(q.x,y+.25,0);if(q.wing)g.rotation.z=.07*Math.sin(now*5+i)});this.actor(id,p.x,h-base+.35,0,now);r.character.rotation.z=-p.dx*.11;r.meter.scale.y=Math.max(.05,h/15);r.meter.position.y=.5+r.meter.scale.y*.5;if(!this.logic.grounded[id])this.chars.get(id)!.setAnimation('jump')}this.snapshot(now,{platforms:this.logic.platforms,height:this.logic.height,grounded:this.logic.grounded,vertical:this.logic.vertical})}
 protected details() {
  return Object.fromEntries(Object.entries(this.logic.players).map(([id, p]) => [id, `高度 ${p.score.toFixed(2)} m`]))
 }
protected status(id:string){return '目前高度 '+this.logic.height[id].toFixed(1)+'｜落到平台再跳躍'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'往上方平台移動｜飛翼頂面可強力反彈')}

}
export default defineGame({gameId:"259-cloud-leap",thumbnail:"☁️",instructions:["搖桿左右移動，按鍵跳躍。","踩雲端平台反彈，踩飛翼頂部可彈更高。","時間到目前高度最高者勝。"],controller:{"type":"joystick","actionButton":"跳躍"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
