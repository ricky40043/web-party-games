import * as THREE from 'three'
import { defineGame,draw,type GameContext } from '@/sdk'
import { box,cylinder } from '@/sdk/expansion-round'
import { BatchStage, star } from '@/sdk/batch-176-stage'
import { Logic } from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"鬆餅疊疊搶食","靠近鬆餅按搶取，只有沒有被上層鬆餅遮住的才能")}
 private cakes:THREE.Group[]=[]
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.plateExtra);cylinder(this.field,7.1,.6,0xd5a36d,0,-.32,0);cylinder(this.field,6.45,.09,0xffe9ce,0,.02,0);for(const p of this.logic.pancakes.filter(p=>p.level===0)){cylinder(this.field,.94,.08,0xf3f7ff,p.x,.09,p.z);cylinder(this.field,.81,.04,0xb5e0ed,p.x,.14,p.z)}for(const p of this.logic.pancakes){const g=new THREE.Group();this.field.add(g);g.position.set(p.x,.23+p.level*.23,p.z);cylinder(g,.68,.22,0xc9894d);cylinder(g,.62,.045,0xf7be70,0,.125,0);if(p.value===3){const s=star(g,.32,0xfff6a1,0,.17,0);s.rotation.x=-Math.PI/2}else box(g,.16,.045,.16,0xffdf86,0,.16,0);this.cakes.push(g)}this.characters(.58);this.camPos.set(0,19,18);this.camLook.set(0,.5,0)}
 protected renderGame(_dt:number,now:number){this.cakes.forEach((g,i)=>{const p=this.logic.pancakes[i];if(this.started&&g.visible&&p.gone){this.particles.spawnSparks(g.position.x,g.position.y+.2,g.position.z,p.value===3?0xffe88b:0xf4bd73,p.value===3?10:4)}g.visible=!p.gone});for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,.12,p.z,now)}this.snapshot(now,{pancakes:this.logic.pancakes.map(b=>({...b,exposed:this.logic.exposed(b.id)}))})}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'只能拿最上層！剩餘 '+this.logic.pancakes.filter(p=>!p.gone).length+' 片',960,126,28,'#fef08a')}
}
export default defineGame({gameId:"178-pancake-pile",thumbnail:"🥞",instructions:["靠近鬆餅按搶取，只有沒有被上層鬆餅遮住的才能拿","星形糖霜3分、普通1分；桌面清空或時間到，最多分者勝","共用餐桌，每疊三層；疊盤隨人數增加"],controller:{type:'joystick',actionButton:"搶鬆餅"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
