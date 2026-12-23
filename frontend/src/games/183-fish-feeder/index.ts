import * as THREE from 'three'
import { defineGame,draw,type GameContext } from '@/sdk'
import { box,ball } from '@/sdk/expansion-round'
import { BatchStage } from '@/sdk/batch-176-stage'
import { Logic } from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"機械魚投球秀","搖桿向下選低魚嘴、向上選高魚嘴；按投球，預判魚嘴開合")}
 private rigs:{jaws:THREE.Group[];mouths:THREE.Mesh[];projectiles:THREE.Mesh[]}[]=[]
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.throwMs ?? 350) / 1000);for(const {p,group} of this.stationGrid(5.4,7)){const jaws:THREE.Group[]=[],mouths:THREE.Mesh[]=[];for(let k=0;k<2;k++){const x=k?1.1:-1.1,y=k?2.55:1.15;const fish=new THREE.Group();group.add(fish);fish.position.set(x,y,-1.7);const body=ball(fish,.8,k?0x68aee6:0x6dc7bd);body.scale.set(1,1,.72);for(const sx of [-.36,.36]){ball(fish,.16,0xffffff,sx,.45,.53);ball(fish,.08,0x29384c,sx,.45,.66)}const mouth=box(fish,.94,.48,.12,0x172033,0,-.13,.67);mouths.push(mouth);const jaw=new THREE.Group();fish.add(jaw);jaw.position.set(0,-.3,.65);box(jaw,.97,.17,.36,0xf3b37b);jaws.push(jaw);box(group,.4,y,.4,0x41637e,x,y/2,-1.7)}const projectiles=Array.from({length:Math.ceil(.65/this.logic.throwMs)},()=>{
 const ballMesh=ball(group,.17,p.hex,0,.55,2.1)
 ballMesh.visible=false
 return ballMesh
});const c=this.character(p.id,group,0,0,2.35);c.root.scale.setScalar(.65);c.setFacing(Math.PI);this.rigs.push({jaws,mouths,projectiles})}this.cameraForStations()}
 private scoredFx=new Map<string,number>()
 protected renderGame(_dt:number,now:number){for(const [i,id] of this.logic.ids.entries()){const p=this.logic.players[id],r=this.rigs[i];if(this.started&&p.score>(this.scoredFx.get(id)??0)){const v=r.projectiles[0].getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y,v.z,p.score-(this.scoredFx.get(id)??0)>=3?0xffd84c:0x8eddf4,10)}this.scoredFx.set(id,p.score);for(let k=0;k<2;k++){const v=this.logic.mouth(k===1,now);r.jaws[k].rotation.x=v?.55:0;r.mouths[k].scale.y=v?1:.12;(r.mouths[k].material as THREE.MeshStandardMaterial).color.setHex(v===3?0xffd84c:0x172033)}
 r.projectiles.forEach((projectile,j)=>{
  const shot=this.logic.shots[id][j]
  projectile.visible=!!shot
  if(!shot)return
  const t=Math.min(1,Math.max(0,(now-shot.start)/.65))
  projectile.position.set((shot.high?1.1:-1.1)*t,.75+(shot.high?1.8:.4)*t+Math.sin(t*Math.PI)*1.1,2.1-3.13*t)
 })
 this.chars.get(id)!.setAnimation(p.shot?'attack':'idle')}this.snapshot(now,{low:this.logic.mouth(false,now+.65),high:this.logic.mouth(true,now+.65)})}
 protected status(id:string){return '目前瞄準 '+(this.logic.players[id].cursor?'高魚嘴':'低魚嘴')}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'開嘴 1 分　金色 3 分　閉嘴 0 分',960,126,28,'#fef08a')}
}
export default defineGame({gameId:"183-fish-feeder",thumbnail:"🐟",instructions:["搖桿向下選低魚嘴、向上選高魚嘴；按投球，預判魚嘴開合飛行時間","魚嘴開啟命中1分、金色發光開口3分、關閉0分，30秒最多分獲勝","各自雙魚嘴場地，共用開口節奏與投球飛行時間"],controller:{type:'joystick',actionButton:"投球"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
