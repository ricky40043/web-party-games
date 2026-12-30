import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"水晶開關搬運","隊友站在踏板上開啟側門。")}
private gems:THREE.Mesh[]=[];private gates:THREE.Mesh[]=[];private pads:THREE.Mesh[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration, this.ctx.options?.perZone);this.arena(14,14,0x64758a);for(let x=-6;x<=6;x+=2)for(let z=-6;z<=6;z+=2)box(this.field,1.95,.04,1.95,0x77889a,x,.02,z);for(const x of [-3.2,3.2]){box(this.field,.25,2.4,4.3,0x4c5f78,x,1.2,-3.65);box(this.field,.25,2.4,4.3,0x4c5f78,x,1.2,3.65);this.gates.push(box(this.field,.3,2.5,3.1,0xa69bb7,x,1.25,0))}for(const q of this.logic.pads)this.pads.push(box(this.field,1.3,.13,1.3,0xd6b969,q.x,.06,q.z));cylinder(this.field,1,.2,0x92c6b5,0,.12,0);for(const q of this.logic.crystals){const m=mesh(this.field,new THREE.OctahedronGeometry(.35),mat(0x79d6d9),q.x,.45,q.z);m.scale.y=1.55;this.gems.push(m)}this.characters(.75);this.camPos.set(0,21,23);this.camLook.set(0,.3,0)}
protected renderGame(_dt:number,now:number){this.gates.forEach((m,i)=>m.position.y=this.logic.open[i]?3.9:1.25);this.pads.forEach((m,i)=>(m.material as THREE.MeshStandardMaterial).color.setHex(this.logic.open[i]?0x7bd3a3:0xd6b969));this.gems.forEach((m,i)=>{const q=this.logic.crystals[i];if(this.started&&m.visible&&q.gone){const v=m.getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y,v.z,0x8fe7ed,12)}m.visible=!q.gone;const p=q.owner?this.logic.players[q.owner]:q;m.position.set(p.x,q.owner?.95:.4+.1*Math.sin(now*4+i),p.z);m.rotation.y=now*1.4});for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,.06,p.z,now);this.chars.get(id)!.setRole(this.logic.carry[id]>=0?'carry':null)}this.snapshot(now,{crystals:this.logic.crystals,pads:this.logic.pads,open:this.logic.open,carry:this.logic.carry})}
protected status(id:string){return this.logic.carry[id]>=0?'帶水晶回中央':'踩踏板開門｜搬水晶'}
protected visual(id:string){return {kind:'text' as const,title:'合作搬運',text:this.status(id)+'｜左門 '+(this.logic.open[0]?'開':'關')+'｜右門 '+(this.logic.open[1]?'開':'關')}}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'已送回 '+this.logic.crystals.filter(q=>q.gone).length+'/'+this.logic.crystals.length+'｜踏板需隊友持續站立')}

}
export default defineGame({gameId:"249-crystal-switches",thumbnail:"💠",instructions: ({ perZone }) => ["隊友站在踏板上開啟側門。","其他人搬水晶回中央；拾取後可從側區退出。",perZone ? `合作送回 ${perZone*3} 枚水晶。` : "合作送回所有水晶。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
