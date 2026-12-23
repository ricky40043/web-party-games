import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"彩虹水柱養花","上下搖桿調整仰角。")}
private rigs=new Map<string,{pump:THREE.Group;petals:THREE.Mesh[];stem:THREE.Mesh;drops:THREE.Mesh[];arc:THREE.Group}>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.goal);for(const {p,group} of this.stationGrid(5,6)){box(group,4.65,.2,5.5,0xa3c9a0,0,.05,0);const pump=new THREE.Group();group.add(pump);pump.position.set(0,.3,1.7);cylinder(pump,.34,.75,0x6a9ab8,0,.35,0);box(pump,.8,.14,.14,0x49667c,0,.88,0);const nozzle=box(pump,.18,.17,.9,0x5c7f94,0,.58,-.45);nozzle.rotation.x=-.2;cylinder(group,.64,.52,0xc58d66,0,.36,-1.7);const stem=cylinder(group,.07,1.4,0x58986c,0,1.1,-1.7);const petals:THREE.Mesh[]=[];for(let j=0;j<8;j++){const a=j*Math.PI/4,m=ball(group,.27,0xf6cd63,Math.cos(a)*.42,1.85+Math.sin(a)*.42,-1.7);m.scale.set(1.2,.8,.5);petals.push(m)}ball(group,.22,0x967342,0,1.85,-1.46);const drops=Array.from({length:15},()=>ball(group,.065,0x74c7ef));const arc=new THREE.Group();group.add(arc);arc.position.set(0,1.1,0);for(let j=0;j<5;j++){const m=mesh(arc,new THREE.TorusGeometry(.65+j*.06,.027,5,28,Math.PI),mat([0xe98f86,0xf1bd6e,0x94c69a,0x7fc1e5,0xb29cdb][j]));m.rotation.y=0}const c=this.character(p.id,group,.9,.2,1.8);c.root.scale.setScalar(.63);c.setFacing(-Math.PI/2);this.rigs.set(p.id,{pump,petals,stem,drops,arc})}this.cameraForStations()}
private bloomFx=new Map<string,number>()
 protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const r=this.rigs.get(id)!,p=this.logic.players[id],a=this.logic.angles[id],grow=p.score/18,t=now-this.logic.water[id];r.pump.rotation.x=-a*.45;r.stem.scale.y=.45+grow*.55;r.petals.forEach((m,i)=>{const angle=i*Math.PI/4;m.scale.setScalar(.25+grow*.75);m.position.set(Math.cos(angle)*(.15+grow*.27),1.3+grow*.55+Math.sin(angle)*(.15+grow*.27),-1.7)});r.arc.visible=grow>.78;if(this.started&&p.score>(this.bloomFx.get(id)??0)){const v=r.petals[0].getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y,v.z,0x8de5ff,5);if(p.score>=18)this.particles.spawnConfetti(v.x,v.y+.5,v.z,24)}this.bloomFx.set(id,p.score);r.drops.forEach((m,i)=>{const f=(t-i*.017)/.42;m.visible=f>=0&&f<=1;if(m.visible)m.position.set(Math.sin(i*2)*.07,.83+Math.sin(f*Math.PI)*(.4+a*1.5),1.3-f*(2.0+a*1.65))});this.chars.get(id)!.setAnimation(t<.28?'swing':'idle',1.5)}this.snapshot(now,{angles:this.logic.angles,targets:Object.fromEntries(this.logic.ids.map(id=>[id,this.logic.target(id)]))})}
protected status(id:string){return '仰角 '+Math.round(this.logic.angles[id]*100)+'｜目標 '+Math.round(this.logic.target(id)*100)+'｜'+this.logic.players[id].score+'/'+this.logic.goal}
protected visual(id:string){return {kind:'text' as const,title:'仰角對準後抽水',text:this.status(id),color:Math.abs(this.logic.angles[id]-this.logic.target(id))<.065?'#7ed3aa':'#f4c779'}}
protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'隨花朵成長提高仰角｜正確澆水 '+this.logic.goal+' 次',960,126,27,'#fef08a')}

}
export default defineGame({gameId:"227-rainbow-pump",thumbnail:"🌻",instructions:["上下搖桿調整仰角。","對準目標後按抽水；花越高所需角度越大。","達到指定澆水次數即盛開。"],controller:{"type":"joystick","actionButton":"抽水"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
