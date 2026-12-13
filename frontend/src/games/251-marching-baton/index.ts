import * as THREE from 'three'
import {defineGame,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import { RhythmStage } from '@/sdk/rhythm-stage'
import {Logic} from './logic'
class Game extends RhythmStage<Logic>{
protected logic!:Logic
  protected rhythmTitle = '對準方向，再按揮棒'
  protected rhythmLabels = [
    { label: '↑', color: '#7dd3fc' }, { label: '↓', color: '#6ee7b7' },
    { label: '←', color: '#fcd34d' }, { label: '→', color: '#f9a8d4' },
  ]
  protected rhythmNotes() {
    return this.logic.beats.filter(beat => beat.at < this.ctx.duration).map(beat => ({
      t: beat.at * 1000, lane: beat.dir, ...this.rhythmLabels[beat.dir],
    }))
  }
constructor(ctx:GameContext){super(ctx,"儀隊起停節拍","看拍點方向，上下交替並按揮棒。")}
private stageLights:THREE.Mesh[]=[];private sticks=new Map<string,THREE.Group>();private stripes:THREE.Mesh[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.music ? t=>this.ctx.music!.align(t) : undefined, (this.ctx.options?.timingMs ?? 280) / 1000);this.arena(19,13,0x879bab);for(let i=0;i<12;i++)this.stripes.push(box(this.field,16,.025,.09,0xd4dfdf,0,.025,-6+i));for(const x of [-8.5,8.5])for(let j=0;j<6;j++){box(this.field,1.4,2.5,1.7,j%2?0xc6a596:0x9fbed0,x,1.25,-5+j*2);box(this.field,.06,.7,.85,0xe7e0c7,x+(x<0?.73:-.73),1.5,-5+j*2)}for(let i=0;i<4;i++)this.stageLights.push(ball(this.field,.28,0xe9c16d,(i-1.5)*.85,3.1,-4));box(this.field,4.8,.35,2.1,0x64788f,0,.1,-4);for(const [i,id] of this.logic.ids.entries()){const c=this.character(id,this.field,(i-(this.logic.ids.length-1)/2)*1.65,.1,1.8);c.root.scale.setScalar(.9);const stick=new THREE.Group();c.root.add(stick);stick.position.set(.43,.82,.16);cylinder(stick,.045,.8,0xe5d4a5,0,.35,0);ball(stick,.12,0xf1c76e,0,.79,0);this.sticks.set(id,stick)}this.camPos.set(0,12,25);this.camLook.set(0,1,0)}
protected renderGame(_dt:number,now:number){const b=this.logic.beats[this.logic.nearest(now)],lit=now>=b.at&&now-b.at<.085;this.stageLights.forEach((m,i)=>(m.material as THREE.MeshStandardMaterial).color.setHex(i===b.dir?(lit?0x70d8a5:0xf2c86b):0x708297));const phase=now%4,walking=now<28&&phase>1.25&&phase<2.85;this.stripes.forEach((m,i)=>m.position.z=((i+(Math.floor(now/4)*1.6+(walking?(phase-1.25):phase>=2.85?1.6:0)))%12)-6);for(const id of this.logic.ids){const p=this.logic.players[id],s=this.sticks.get(id)!,c=this.chars.get(id)!;s.rotation.x=p.dz*.9;s.rotation.z=-p.dx*.9;c.setAnimation(now-p.last<.22?'attack':walking?'run':'idle')}this.snapshot(now,{beat:b,beatIndex:this.logic.nearest(now),used:this.logic.used})}
protected status(id:string){const b=this.logic.beats[this.logic.nearest()];return (this.logic.used[id].includes(this.logic.nearest())?'已完成｜':'')+['上','下','左','右'][b.dir]+'＋揮棒'}

}
export default defineGame({gameId:"251-marching-baton",thumbnail:"🥁",instructions:["看拍點方向，上下交替並按揮棒。","綠燈時揮棒3分，稍偏1分。","末段改為左右揮棒，總分最高勝。"],controller:{"type":"joystick","actionButton":"揮棒"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
