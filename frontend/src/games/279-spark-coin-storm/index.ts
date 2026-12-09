import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"雙電塔金幣風暴","搖桿搶金幣。")}
private sparks:THREE.Mesh[]=[];private coins:THREE.Mesh[]=[];private towers:THREE.Group[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.coinIntervalMs ?? 380) / 1000);this.arena(14,14,0x526d85);for(let x=-5;x<=5;x+=2)for(let z=-5;z<=5;z+=2){box(this.field,1.92,.045,1.92,0x657f96,x,.025,z);box(this.field,.04,.03,1.8,0x9bb6c6,x,.055,z)}for(const q of this.logic.towers){const g=new THREE.Group();this.field.add(g);g.position.set(q.x,0,q.z);cylinder(g,.66,.35,0x94a4ae,0,.18,0);cylinder(g,.27,2.4,0x697c93,0,1.3,0);for(let j=0;j<5;j++)cylinder(g,.53,.12,0x99b4cb,0,.65+j*.32,0);ball(g,.42,0xf4cf77,0,2.65,0);this.towers.push(g)}for(let i=0;i<90;i++)this.sparks.push(mesh(this.field,new THREE.OctahedronGeometry(.23),new THREE.MeshBasicMaterial({color:0xf9dc7b})));for(let i=0;i<60;i++){const m=cylinder(this.field,.24,.1,0xf4c96c);m.rotation.x=Math.PI/2;this.coins.push(m)}this.characters(.76);this.camPos.set(0,20,23);this.camLook.set(0,.5,0)}
protected renderGame(_dt:number,now:number){this.towers[1].visible=now>=5;this.sparks.forEach((m,i)=>{const q=this.logic.sparks[i];m.visible=!!q;if(q){m.position.set(q.x,.38,q.z);m.rotation.set(now*5,now*7,0);m.scale.setScalar(1+.13*Math.sin(now*16+i))}});this.coins.forEach((m,i)=>{const q=this.logic.coins[i];m.visible=!!q;if(q){m.position.set(q.x,.32,q.z);m.rotation.y=now*3}});for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,.05,p.z,now)}this.snapshot(now,{sparks:this.logic.sparks,coins:this.logic.coins,stun:this.logic.stun})}
protected status(id:string){return this.now<this.logic.stun[id]?'電擊！扣3枚':'撿金幣｜避開放射電火花'}
protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'電塔 '+(this.now>=5?2:1)+'/2｜碰火花扣3枚金幣',960,126,28,'#fef08a')}

}
export default defineGame({gameId:"279-spark-coin-storm",thumbnail:"⚡",instructions:["搖桿搶金幣。","避開電塔放射火花，碰到扣3枚。","5秒後第二座塔啟用。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
