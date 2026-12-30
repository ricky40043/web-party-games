import { survivalLabel } from '../result-labels'
import * as THREE from 'three'
import { defineGame,draw,type GameContext } from '@/sdk'
import { box,ball } from '@/sdk/expansion-round'
import { BatchStage } from '@/sdk/batch-176-stage'
import { Logic } from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"球場衝鋒閃避","看黃色預警帶｜避開整列機器人")}
 private rigs:{root:THREE.Group;lane:THREE.Mesh;runner:THREE.Group}[]=[]
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.waveMs ?? 2400) / 1000);this.arena(13,13,0x5ba76a);for(let i=-5;i<=5;i+=2.5){box(this.field,.065,.04,12,0xe6f8db,i,.01,0);box(this.field,12,.04,.065,0xe6f8db,0,.01,i)}for(const x of [-6.7,6.7])for(let j=0;j<4;j++)box(this.field,.6,.55,2.8,0x486181,x,.18,(j-1.5)*3);for(const w of this.logic.waves){const root=new THREE.Group();this.field.add(root);root.position.set(w.axis===0?w.lane:0,.04,w.axis===1?w.lane:0);if(w.axis===1)root.rotation.y=Math.PI/2;const lane=box(root,1.48,.035,12.5,0xffcb45);const runner=new THREE.Group();root.add(runner);box(runner,.88,1.0,.66,0xf06b52,0,.52,0);ball(runner,.41,0x384965,0,1.25,0);for(const x of [-.55,.55])box(runner,.28,.62,.38,0xe2e8f0,x,.51,0);this.rigs.push({root,lane,runner})}this.characters(.72);this.camPos.set(0,19,21);this.camLook.set(0,.3,0)}
 protected renderGame(_dt:number,now:number){for(const [i,w] of this.logic.waves.entries()){const rig=this.rigs[i],age=now-w.start;rig.root.visible=age>=0&&age<1.6;rig.runner.position.z=age<1?-6.6:-6.6+Math.min(1,(age-1)/.6)*13.2;(rig.lane.material as THREE.MeshStandardMaterial).color.setHex(age<1?0xffcc42:0xe95b4f)}for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,0,p.z,now)}this.snapshot(now,{waves:this.logic.waves})}
 protected details() {
  return Object.fromEntries(Object.entries(this.logic.players).map(([id, p]) => [id, survivalLabel(p.out ? p.score : null)]))
 }
 protected status(id:string){return '剩餘生命 '+this.logic.players[id].hp+'/3'}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'黃線預警 → 紅線衝鋒　｜　三次命中出局')}
}
export default defineGame({gameId:"180-grid-charge",thumbnail:"🏟️",instructions:["看球場黃色預警帶，移動避開即將衝過整列的機器人","每人3命，衝鋒命中扣1命；三次出局，存活者並列勝","2～8人共用球場；後半段橫縱多列預警"],controller:{type:'joystick'},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
