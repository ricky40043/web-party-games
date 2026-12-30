import { survivalLabel } from '../result-labels'
import * as THREE from 'three'
import { defineGame,draw,type GameContext } from '@/sdk'
import { box,ball,cylinder } from '@/sdk/expansion-round'
import { BatchStage } from '@/sdk/batch-176-stage'
import { HeldWeapon } from '@/sdk/three/weapons'
import { Logic } from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"噴泉水槍擂台","移動決定朝向｜噴水推下對手")}
 private guns=new Map<string,HeldWeapon>()
 private jets:THREE.Group[]=[];private tanks:THREE.Mesh[]=[];private splashed=new Set<string>()
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.ammoCapacity);cylinder(this.field,8.1,.48,0x5ccbea,0,-.57,0);cylinder(this.field,6,.48,0xc4edf0,0,-.25,0);cylinder(this.field,5.8,.07,0x91d8df,0,.015,0);for(let i=0;i<24;i++){const a=i*Math.PI/12;box(this.field,.18,.08,.25,0xffffff,Math.cos(a)*5.95,.04,Math.sin(a)*5.95)}this.characters(.8);for(const id of this.logic.ids){const c=this.chars.get(id)!;this.guns.set(id,new HeldWeapon(this.engine.scene,c,'rifle'));const tank=box(c.root,.36,.46,.2,0x2aa7db,0,.68,-.3);c.strap(tank,'back',new THREE.Vector3(0,-.2,-.26));this.tanks.push(tank)}for(let i=0;i<this.logic.ids.length;i++){const g=new THREE.Group();this.field.add(g);const m=box(g,.26,.22,3.9,0x58d9ff,0,1.02,2.6);(m.material as THREE.MeshStandardMaterial).transparent=true;(m.material as THREE.MeshStandardMaterial).opacity=.7;for(let j=0;j<5;j++)ball(g,.11,0xc8f7ff,Math.sin(j)*.2,1.05,1.1+j*.72);g.visible=false;this.jets.push(g)}this.camPos.set(0,18,20);this.camLook.set(0,.4,0)}
 protected afterCharacters(){for(const [id,g] of this.guns)g.update(!this.logic.players[id].out&&!this.podium.group.visible)}
 destroy(){this.guns.forEach(g=>g.dispose());super.destroy()}
 protected renderGame(_dt:number,now:number){this.jets.forEach((g,i)=>{const s=this.logic.streams[i];g.visible=!!s;if(s){g.position.set(s.x,0,s.z);g.rotation.y=Math.atan2(s.fx,s.fz)}});for(const [i,id] of this.logic.ids.entries()){const p=this.logic.players[id];this.actor(id,p.x,p.out?-.5:0,p.z,now);this.guns.get(id)!.aim(null);if(this.started&&p.out&&!this.splashed.has(id)){this.splashed.add(id);this.particles.spawnSparks(p.x,.15,p.z,0x8beaff,16)}(this.tanks[i].material as THREE.MeshStandardMaterial).color.setHex(p.ammo?0x2aa7db:0xf19a64)}this.snapshot(now)}
 protected details() {
  return Object.fromEntries(Object.entries(this.logic.players).map(([id, p]) => [id, survivalLabel(p.out ? p.score : null)]))
 }
 protected status(id:string){const p=this.logic.players[id];return p.out?'落水淘汰':p.ammo?'水量 '+p.ammo+'/'+this.logic.ammoCapacity+'｜瞄準對手':'水箱空了，按鍵補水'}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'水槍有固定彈量　｜　站在圓台上，別掉進水裡！')}
}
export default defineGame({gameId:"181-fountain-duel",thumbnail:"💦",instructions:["移動時決定朝向，按動作鍵朝前噴水，將對手推下圓形平台","水槍有固定彈量，耗盡按動作鍵補滿；30秒存活者並列勝","2～8人共享擂台；有方向、射程、彈藥及水柱推力"],controller:{type:'joystick',actionButton:"噴水／補水"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
