import * as THREE from 'three'
import {defineGame,type GameContext,type PlayerInput} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import { RhythmStage } from '@/sdk/rhythm-stage'
import {Logic} from './logic'
class Game extends RhythmStage<Logic>{
protected logic!:Logic
  protected rhythmInput(input: PlayerInput) {
    return input.inputType === 'swing' && input.inputData?.dir === 'forward'
      && (input.inputData?.measuredDir === 'forward' || input.inputData?.fallback === true)
  }
  protected rhythmTitle = '水果到線時穿刺'
  protected rhythmLabels = [{ label: '穿刺', color: '#86efac' }]
  protected rhythmNotes() {
    const fruit = ['🍓', '🍍', '🍏', '🍇']
    return this.logic.beats.map((at, i) => ({ t: at * 1000, lane: 0, label: fruit[i % 4], color: '#86efac' }))
  }
constructor(ctx:GameContext){super(ctx,"飛果穿刺節拍","觀察水果拋物線與綠燈、聽拍點。")}
private rigs=new Map<string,{fruit:THREE.Mesh[];skewer:THREE.Group;lamp:THREE.Mesh}>();private palette=[0xe58a80,0xf1ca73,0x8fc09a,0xba99d2]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.music?.beats, (this.ctx.options?.timingMs ?? 260) / 1000);for(const {p,group} of this.stationGrid(4.5,6.4)){box(group,4,.16,5.8,0xb7cfa5,0,.06,0);for(const x of [-1.8,1.8]){cylinder(group,.1,2.8,0xb18b62,x,1.4,-1.9);ball(group,.55,0x79a881,x,2.9,-1.9)}box(group,3.7,.2,1.5,0xd5b37e,0,.55,-1.6);box(group,3.8,.25,1.4,0xf2c975,0,2.6,-1.6);const fruit:THREE.Mesh[]=[];for(let i=0;i<5;i++){const m=ball(group,.23,this.palette[i%4]);m.visible=false;fruit.push(m)}const skewer=new THREE.Group();group.add(skewer);cylinder(skewer,.04,1.55,0xb18b61,0,0,0).rotation.x=Math.PI/2;mesh(skewer,new THREE.ConeGeometry(.09,.25,6),mat(0xd4dae0),0,0,-.84).rotation.x=-Math.PI/2;const lamp=ball(group,.18,0xf1bf6c,0,.95,.8);const c=this.character(p.id,group,0,.1,2.1);c.root.scale.setScalar(.76);c.setFacing(Math.PI);c.hold(skewer,{aimed:true,grip:new THREE.Vector3(0,0,.6)});this.rigs.set(p.id,{fruit,skewer,lamp})}this.cameraForStations()}
private beatFx=new Map<string,number>()
 protected renderGame(_dt:number,now:number){const i=this.logic.nearest(now),beat=this.logic.beats[i];for(const id of this.logic.ids){const p=this.logic.players[id],r=this.rigs.get(id)!,age=now-p.last;r.skewer.position.set(.36,.85,1.7-(age<.26?Math.sin(age/.26*Math.PI)*.9:0));if(this.started&&p.score>(this.beatFx.get(id)??0)){const v=r.skewer.getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y,v.z,0xffcf83,this.logic.result[id]===3?9:4)}this.beatFx.set(id,p.score);const list=this.logic.beats.map((at,j)=>({at,j})).filter(q=>q.at-now<=1.05&&q.at-now>=-.25);r.fruit.forEach((m,j)=>{const q=list[j];m.visible=!!q&&!this.logic.used[id].includes(q.j);if(q){const t=Math.min(1,Math.max(0,1-(q.at-now)/1.05));m.position.set(.36+Math.sin(q.j*2.3)*(1-t)*.8,.85+Math.sin(t*Math.PI)*1.4,-1.65+t*2.5);(m.material as THREE.MeshStandardMaterial).color.setHex(this.palette[q.j%4])}});(r.lamp.material as THREE.MeshStandardMaterial).color.setHex(now>=beat&&now-beat<=.085?0x70d8a5:0xf1bf6c);this.chars.get(id)!.setAnimation(age<.23?'attack':'idle')}this.snapshot(now,{beat,beatIndex:i,used:this.logic.used})}
protected status(id:string){return this.now-this.logic.players[id].last<.4?(this.logic.result[id]===3?'完美！':'稍偏'):'水果到線時向前穿刺'}

}
export default defineGame({gameId:"265-fruit-skewer-beat",thumbnail:"🍓",instructions:["觀察水果拋物線與綠燈、聽拍點。","手機螢幕朝向自己，水果飛到線上時，把手機向前短推做穿刺動作。","完美3分、稍偏1分，同一果只能得分一次。"],controller:{"type":"swing","swingDirection":"forward","rhythmTap":true},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
