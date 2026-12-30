import { survivalLabel } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"雙指針變速跳躍","角色隨時針轉動。")}
private hourHand=new THREE.Group();private minuteHand=new THREE.Group();private face!:THREE.Mesh
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.rotationPercent);this.face=cylinder(this.field,6,.4,0xd6d3c5,0,-.2,0);cylinder(this.field,5.7,.04,0xf0e8d5,0,.02,0);for(let i=0;i<60;i++){const a=i*Math.PI/30,r=i%5===0?5.15:5.4;box(this.field,i%5===0?.14:.055,.025,i%5===0?.56:.24,0x697b8d,Math.sin(a)*r,.06,Math.cos(a)*r).rotation.y=a}this.field.add(this.hourHand,this.minuteHand);box(this.hourHand,1.1,.2,5.55,0x7da2ba,0,.23,2.78);box(this.minuteHand,.21,.3,5.9,0xd79870,0,.55,2.95);mesh(this.minuteHand,new THREE.ConeGeometry(.32,.55,4),mat(0xd79870),0,.55,5.92).rotation.x=Math.PI/2;cylinder(this.field,.6,.5,0xb4a58a,0,.25,0);this.characters(.65);this.camPos.set(0,20,23);this.camLook.set(0,.4,0)}
protected renderGame(_dt:number,now:number){this.hourHand.rotation.y=this.logic.hour;this.minuteHand.rotation.y=this.logic.minute;this.face.rotation.y=0;for(const id of this.logic.ids){const p=this.logic.players[id],h=this.logic.height(id,now);this.actor(id,p.x,p.out?-.3:.36+h,p.z,now);if(h>.1&&!p.out)this.chars.get(id)!.setAnimation('jump')}this.snapshot(now,{hour:this.logic.hour,minute:this.logic.minute,jump:this.logic.jump,radii:Object.fromEntries(this.logic.ids.map(id=>[id,this.logic.radius(id)]))})}
 protected details() {
  return Object.fromEntries(Object.entries(this.logic.players).map(([id, p]) => [id, survivalLabel(p.out ? p.score : null)]))
 }
protected status(id:string){return this.logic.players[id].out?'已淘汰':'跟隨時針｜看準分針跳躍'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'時針與分針各自變速及反轉｜每10秒交換位置',27)}

}
export default defineGame({gameId:"280-clock-hand-hop",thumbnail:"🕰️",instructions: ({ rotationPercent }) => [
    '跟著時針轉，每 10 秒自動換位置。',
    rotationPercent ? `轉速 ${rotationPercent}%。指針會變速、反轉，分針靠近就跳！` : '指針會變速、反轉，分針靠近就跳！',
    '碰到分針就淘汰。撐到時間到的人並列第一。',
  ],controller:{"type":"joystick","actionButton":"跳躍"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
