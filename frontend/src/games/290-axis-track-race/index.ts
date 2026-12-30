import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"雙軸機車障礙賽","隊友各控一軸，單人隊控制雙軸。")}
private rigs:{car:THREE.Group;hazards:THREE.Mesh[];flags:THREE.Mesh[]}[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.stunMs ?? 650) / 1000);for(let s=0;s<2;s++){const g=new THREE.Group();g.position.x=s===0?-5.5:5.5;this.field.add(g);box(g,10.5,.25,11.5,0x849a8e,0,-.16,-.4);for(let i=1;i<this.logic.path.length;i++){const a=this.logic.path[i-1],b=this.logic.path[i];box(g,Math.abs(b.x-a.x)+1.4,.12,Math.abs(b.z-a.z)+1.4,0x596f85,(a.x+b.x)/2,.04,(a.z+b.z)/2)}const flags=this.logic.path.map(q=>cylinder(g,.19,.08,0xe9c77e,q.x,.15,q.z));const hazards=this.logic.hazards(0).map(()=>box(g,.78,.78,.78,0xe4a185));const car=new THREE.Group();g.add(car);box(car,1.12,.4,1.3,s===0?0xe38c80:0x7db9df,0,.35,0);for(const x of [-.6,.6])for(const z of [-.46,.46])cylinder(car,.21,.13,0x405168,x,.24,z).rotation.z=Math.PI/2;for(const [i,id] of this.logic.members[s].entries())this.character(id,car,(i%2-.5)*.56,.58,(Math.floor(i/2)-(this.logic.members[s].length>2?.5:0))*.62).root.scale.setScalar(.42);this.rigs.push({car,hazards,flags})}this.camPos.set(0,27,29);this.camLook.set(0,.3,0)}
private checkpointFx=[1,1]
 protected renderGame(dt:number,now:number){for(let s=0;s<2;s++){const q=this.logic.cars[s],r=this.rigs[s];{const dx=q.x-r.car.position.x,dz=q.z-r.car.position.z;if(Math.hypot(dx,dz)>.004){const d=Math.atan2(dx,dz)-r.car.rotation.y;r.car.rotation.y+=Math.atan2(Math.sin(d),Math.cos(d))*Math.min(1,dt*12)}}r.car.position.set(q.x,.09,q.z);if(this.started&&q.next>this.checkpointFx[s]){const v=r.car.getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y+.4,v.z,0xffd77b,10);if(q.next>8)this.particles.spawnConfetti(v.x,v.y+1,v.z,24)}this.checkpointFx[s]=q.next;r.car.rotation.z=now<q.stun?.12*Math.sin(now*35):0;r.hazards.forEach((m,i)=>{const h=this.logic.hazards(now)[i];m.position.set(h.x,.46,h.z)});r.flags.forEach((m,i)=>(m.material as THREE.MeshStandardMaterial).color.setHex(i<q.next?0x83caa4:0xe9c77e))}this.snapshot(now,{cars:this.logic.cars,path:this.logic.path,hazards:this.logic.hazards(now),teamOf:this.logic.teamOf,roles:Object.fromEntries(this.logic.ids.map(id=>[id,this.logic.role(id)]))})}
protected status(id:string){const q=this.logic.cars[this.logic.teamOf[id]];return ['左右','上下','雙軸'][this.logic.role(id)]+'控制｜檢查點 '+(q.next-1)+'/8'+(this.now<q.stun?'｜碰撞暈眩':'')}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'雙軸分工｜紅 '+(this.logic.cars[0].next-1)+'/8｜藍 '+(this.logic.cars[1].next-1)+'/8')}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"290-axis-track-race",thumbnail:"🚕",instructions:["隊友各控一軸，單人隊控制雙軸。","沿道路依序通過八個檢查點。","避開移動障礙，先到終點勝。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
