import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"反彈球靶足球","搶球、瞄準踢球｜清除敵隊靶牌")}
 private targets:THREE.Group[]=[];private puck!:THREE.Group;private rings=new Map<string,THREE.Mesh>()
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.targetCount);this.arena(13,14,0x6d9e87);for(let i=0;i<6;i++)box(this.field,11.7,.025,2,i%2?0x82b49a:0x72a78f,0,.025,i*2-5);box(this.field,11.7,.035,.07,0xf4f1db,0,.05,0);const circle=mesh(this.field,new THREE.TorusGeometry(1.45,.035,6,48),mat(0xf4f1db));circle.rotation.x=Math.PI/2;circle.position.y=.06;for(const x of [-6,6]){box(this.field,.22,.85,13.4,0x6c839b,x,.38,0);box(this.field,.27,.12,13.4,0xd5e0e5,x,.85,0)}for(const q of this.logic.targets){const root=new THREE.Group();this.field.add(root);root.position.set(q.x,0,q.z);const color=q.side===0?0xe88478:0x6cb8e7;cylinder(root,.44,.18,0x536779,0,.09,0);box(root,.72,.78,.36,color,0,.55,0);ball(root,.23,0xffd26b,0,.96,0);for(const x of [-.15,.15])ball(root,.07,0x36485d,x,.62,q.side===0?-.21:.21);this.targets.push(root)}this.puck=new THREE.Group();this.field.add(this.puck);cylinder(this.puck,.34,.2,0xf4cf65,0,.15,0);const m=ball(this.puck,.3,0x638eaf,0,.22,0);m.scale.y=.53;for(let i=0;i<6;i++){const a=i*Math.PI/3;box(this.puck,.07,.055,.24,0xf0e2bd,Math.sin(a)*.18,.30,Math.cos(a)*.18).rotation.y=a}this.characters(.74);for(const id of this.logic.ids){const s=this.logic.teamOf[id],r=mesh(this.field,new THREE.TorusGeometry(.49,.043,6,30),mat(s===0?0xef8d82:0x6eb8e9));r.rotation.x=Math.PI/2;this.rings.set(id,r)}this.camPos.set(0,19,23);this.camLook.set(0,.5,0)}
 protected renderGame(_dt:number,now:number){const b=this.logic.ball;this.puck.position.set(b.x,.02,b.z);this.puck.rotation.y+=Math.hypot(b.vx,b.vz)*.06;for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,.07,p.z,now);const r=this.rings.get(id)!;r.position.set(p.x,.07,p.z);r.scale.setScalar(this.logic.owner===id?1.2:1)}this.targets.forEach((m,i)=>{const q=this.logic.targets[i];if(q.gone&&m.visible){this.spark('target'+i,q.x,.7,q.z,0xfad36f,12);this.particles.spawnDust(q.x,.2,q.z,4);m.visible=false}});this.snapshot(now,{teamOf:this.logic.teamOf,targets:this.logic.targets,ball:this.logic.ball,owner:this.logic.owner,teamScore:this.logic.teamScore,serve:this.logic.serve})}
 protected status(id:string){return this.logic.owner===id?'持球｜瞄準踢球':this.logic.owner&&this.logic.teamOf[this.logic.owner]!==this.logic.teamOf[id]?'靠近持球對手可搶球':'追球／接球'}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'紅隊 '+this.logic.teamScore[0]+'/'+this.logic.targetCount+'　｜　藍隊 '+this.logic.teamScore[1]+'/'+this.logic.targetCount)}
 protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"215-ricochet-soccer",thumbnail:"⚽",instructions:["兩隊靠近球自動控球，搖桿面向敵方目標，按鍵踢球；靠近對手持球者可按鍵搶球。","球撞到邊牆會反彈，擊中敵方靶牌得分，下一球由對方發球。","先清除所有敵方靶牌或時間到擊中最多的隊伍勝。"],controller:{"type":"joystick","actionButton":"踢球／搶球"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
