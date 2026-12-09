import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,mesh,mat,cylinder} from '@/sdk/expansion-round'
import {Logic} from './logic'
class Game extends ExpansionRound{
 private logic!:Logic;private dragon=new THREE.Group();private flame=new THREE.Group();private warning!:THREE.Mesh
 constructor(ctx:GameContext){super(ctx,'暗夜火龍求生','留意火光與衝撞｜不要掉落')}
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.warningMs ?? 700) / 1000);const r=this.logic.radius;mesh(this.field,new THREE.CylinderGeometry(r,r*.87,.6,64),mat(0x182336),0,-.31,0);const edge=mesh(this.field,new THREE.TorusGeometry(r,.065,6,64),mat(0x566a86),0,.025,0);edge.rotation.x=Math.PI/2;for(let i=0;i<4;i++){const a=i*Math.PI/2,x=Math.cos(a)*r,z=Math.sin(a)*r;cylinder(this.field,.16,1.5,0x4b5563,x,.75,z);ball(this.field,.25,0xe6a85a,x,1.62,z)}
 this.field.add(this.dragon);const body=ball(this.dragon,.78,0x273047,0,.72,0);body.scale.set(1.3,.8,.9);ball(this.dragon,.57,0x3f5066,1.02,.98,0);for(const z of [-.25,.25]){ball(this.dragon,.08,0xf59e0b,1.46,1.12,z);const wing=mesh(this.dragon,new THREE.ConeGeometry(.7,1.55,3),mat(0x303a52),-.25,1.18,z*4);wing.rotation.z=Math.PI/2}this.dragon.add(this.flame);for(let i=0;i<10;i++){const f=ball(this.flame,.31+i*.045,i%2?0xf97316:0xfbbf24,1.05+i*.42,.46,Math.sin(i*2.3)*i*.10);f.scale.y=.65}
 this.warning=box(this.dragon,4.8,.035,.10,0xef9d43,2.4,.04,0)
 for(const p of this.ctx.players){const s=this.logic.players[p.id];this.character(p.id,this.field,s.x,0,s.y)}this.camPos.set(0,23,23);this.camLook.set(0,0,0)}
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.axis(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y))}
 protected simulate(dt:number,now:number){for(const id of this.logic.step(dt,now)){this.ctx.audio.fail();this.prompt(id,'淘汰',undefined,true)}}
 protected disconnect(id:string){this.logic.axis(id,0,0)}
 protected renderGame(_dt:number,now:number){const b=this.logic.boss;this.dragon.position.set(b.x,0,b.y);this.dragon.rotation.y=-b.angle;this.dragon.visible=b.phase!=='roam';this.flame.visible=b.phase==='fire';this.warning.visible=b.phase==='warning';this.flame.scale.setScalar(.96+.04*Math.sin(now*28));for(const [id,c] of this.chars){const p=this.logic.players[id];c.root.position.set(p.x,p.outAt===null?0:-Math.max(0,now-p.outAt)*2,p.y);c.root.visible=p.outAt===null||now-p.outAt<.6;c.setAnimation(p.outAt!==null?'fall':Math.hypot(p.dx,p.dy)>.1?'run':'idle')}this.engine.canvas.dataset.previewNight=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),boss:b,radius:this.logic.radius,now})}
 protected scores(){return this.logic.scores()}
 protected isOver(){return this.logic.over(this.now)}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'剩餘 '+this.logic.alive().length+' 人｜暗夜求生',960,126,28,'#fef08a')}
}
export default defineGame({gameId:"159-night-dragon",thumbnail:"🐉",instructions:["小心暗場中的火龍，移動避開衝撞及噴火扇形。","只有攻擊預警時顯示短暫輪廓；掉出平台或被火龍擊中立即淘汰。","30秒最後存活者勝。"],controller:{"type":"joystick"},scoring:{unit:"生存分"},create:ctx=>new Game(ctx)})
