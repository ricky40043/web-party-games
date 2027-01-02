import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {barPins} from '@/animations/holds'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"化石輪廓鑽切","搖桿移動鑽頭，依序沿輪廓前進。")}
private rigs=new Map<string,{bit:THREE.Mesh;points:THREE.Mesh[];drill:THREE.Group;fossil:THREE.Group}>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.sampleCount);for(const {p,group} of this.stationGrid(5.8,6.8)){const site=new THREE.Group();group.add(site);site.scale.setScalar(.61);box(site,9,.44,9,0x9c9183,0,-.14,0);box(site,8.65,.06,8.65,0xbfb19e,0,.13,0);const fossil=new THREE.Group();site.add(fossil);const core=mesh(fossil,new THREE.OctahedronGeometry(1.04),mat(0xded1b6),0,.25,0);core.scale.set(1.3,.25,1.5);for(let j=0;j<7;j++){const a=j*Math.PI*2/7;const m=box(fossil,.23,.14,1.4,0xe4d9c3,Math.cos(a)*1.03,.27,Math.sin(a)*1.03);m.rotation.y=Math.PI/2-a}const points=this.logic.path.map(q=>{const m=ball(site,.12,0x6b7381,q.x,.25,q.z);m.scale.y=.55;return m});const drill=new THREE.Group();site.add(drill);cylinder(drill,.2,.5,0xd3a45f,0,.62,0);const bit=mesh(drill,new THREE.ConeGeometry(.17,.48,10),mat(0x6c7d91),0,.27,0);bit.rotation.z=Math.PI;box(bit,.05,.4,.3,0x4b5a68);box(drill,.68,.1,.1,0x62738a,0,.92,0);this.character(p.id,site,0,.19,0).root.scale.setScalar(.66);this.rigs.set(p.id,{bit,points,drill,fossil})}this.cameraForStations()}
private completeFx=new Set<string>()
 protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id],r=this.rigs.get(id)!,n=this.logic.progress[id];this.actor(id,p.x,.18,p.z,now);r.drill.position.set(p.x,.03,p.z+.36);r.bit.rotation.y=now*11;const c=this.chars.get(id)!;c.setFacing(0);c.pin(p.out?null:barPins(r.drill,.24,.92));r.points.forEach((m,i)=>{(m.material as THREE.MeshStandardMaterial).color.setHex(i<=n?0x67c9a1:i===n+1?0xf0c56f:0x6b7381);m.scale.setScalar(i===n+1?1.35:1)});r.fossil.position.y=n>=this.logic.sampleCount?.2+.07*Math.sin(now*6):0;if(this.started&&n>=this.logic.sampleCount&&!this.completeFx.has(id)){this.completeFx.add(id);const v=r.fossil.getWorldPosition(new THREE.Vector3());this.particles.spawnConfetti(v.x,v.y+.5,v.z,20)}if(Math.hypot(p.dx,p.dz)>.15&&!p.out)this.spark(id,p.x,.23,p.z,0xd6c6ab,2)}this.snapshot(now,{path:this.logic.path,progress:this.logic.progress})}
protected status(id:string){return this.logic.players[id].out?'偏離輪廓，停止鑽切':'輪廓 '+this.logic.progress[id]+'/'+this.logic.sampleCount+'｜精確度 '+this.logic.players[id].score+'%'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'沿金色提示點鑽切｜偏離太遠即停止')}

}
export default defineGame({gameId:"256-fossil-drill",thumbnail:"🦴",instructions:["搖桿移動鑽頭，依序沿輪廓前進。","越貼近提示點連成的輪廓線得分越高。","偏離輪廓過遠停止鑽切。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
