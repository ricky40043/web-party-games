import * as THREE from 'three'
import {defineGame,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import { RhythmStage } from '@/sdk/rhythm-stage'
import {Logic} from './logic'
class Game extends RhythmStage<Logic>{
protected logic!:Logic
  protected rhythmTitle = '看準拍線抽布'
  protected rhythmLabels = [{ label: '抽布', color: '#fbbf24' }]
  protected rhythmNotes() {
    return Array.from({ length: 12 }, (_, i) => ({ t: this.logic.target(i) * 1000, lane: 0, label: '布', color: '#fbbf24' }))
      .filter(note => note.t < this.ctx.duration * 1000)
  }
constructor(ctx:GameContext){super(ctx,"餐桌抽布節奏","每三秒一次抽布機會。")}
private tables=new Map<string,{cloth:THREE.Mesh;cups:THREE.Group[];lamp:THREE.Mesh}>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.music ? t=>this.ctx.music!.nearest(t) : undefined, (this.ctx.options?.timingMs ?? 280) / 1000);for(const {p,group} of this.stationGrid(4.6,5.6)){box(group,4.2,.17,4.3,0xb8a79a,0,.06,0);for(const x of [-1.15,1.15])for(const z of [-.75,.75])box(group,.17,1.1,.17,0x8b6e56,x,.55,z);box(group,2.7,.18,1.95,0xd3b58a,0,1.15,0);const cloth=box(group,2.77,.045,2.01,0xd98585,0,1.27,0);const cups:THREE.Group[]=[];for(let j=0;j<3;j++){const g=new THREE.Group();group.add(g);cylinder(g,.22,.12,0xc7d6d8,0,.06,0);cylinder(g,.055,.36,0xb1c7cc,0,.3,0);mesh(g,new THREE.CylinderGeometry(.26,.1,.37,16),mat(0x9ec9d9),0,.58,0);cylinder(g,.23,.035,0xe7c17b,0,.74,0);cups.push(g)}const lamp=ball(group,.2,0xe6b65c,0,1.9,-1.25);this.character(p.id,group,0,.1,1.65).root.scale.setScalar(.7);this.tables.set(p.id,{cloth,cups,lamp})}this.cameraForStations()}
private resultFx=new Map<string,number>()
 protected renderGame(_dt:number,now:number){const t=now%3;for(const id of this.logic.ids){const p=this.logic.players[id],a=this.tables.get(id)!,v=this.logic.result[id],age=now-p.last,done=p.answered===this.logic.round,f=done?Math.min(1,age/.3):0;if(this.started&&done&&this.resultFx.get(id)!==this.logic.round){this.resultFx.set(id,this.logic.round);const pt=a.cloth.getWorldPosition(new THREE.Vector3());if(v===3)this.particles.spawnSparks(pt.x,pt.y+.5,pt.z,0xffde89,8);else if(v===0)this.particles.spawnDust(pt.x,pt.y,pt.z,3)}a.cloth.position.z=f*2.9;a.cloth.visible=!done||age<.6;a.cups.forEach((m,j)=>{m.position.set((j-1)*.78,1.31-(done&&v===0?Math.min(1.2,age*1.6):0),0);m.rotation.z=done&&v===0?Math.min(1.5,age*3)*(j%2?1:-1):done&&v===1?.15*Math.sin(age*20)*Math.max(0,1-age):0});(a.lamp.material as THREE.MeshStandardMaterial).color.setHex(now>=this.logic.target(this.logic.round)&&now-this.logic.target(this.logic.round)<.085?0x77d8a6:0xe6b65c);this.chars.get(id)!.setAnimation(age<.28?'swing':'idle',1.6)}this.snapshot(now,{phase:t,target:this.logic.target(this.logic.round),round:this.logic.round,result:this.logic.result})}
protected status(id:string){const v=this.logic.result[id];return v===3?'完美！':v===1?'杯具晃動':v===0?'杯具倒下':'看準綠燈抽布'}

}
export default defineGame({gameId:"250-tablecloth-pull",thumbnail:"🍷",instructions:["每三秒一次抽布機會。","綠燈時按抽布，完美3分，稍偏1分。","抽錯杯具會倒，每輪不可補按。"],controller:{"type":"joystick","rhythmTap":true,"actionButton":"抽布"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
