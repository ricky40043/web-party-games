import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"雙半徽章接合賽","各側拾取半片，帶回中央接合台。")}
private hazards:THREE.Mesh[][]=[[],[]];private cargo=new Map<string,THREE.Mesh>();private banks:THREE.Mesh[][][]=[[[],[]],[[],[]]];private palette=[0xf1c361,0x83d3bb,0xe88b99]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.stunMs ?? 800) / 1000);for(let s=0;s<2;s++){const root=new THREE.Group();this.field.add(root);root.position.x=s===0?-5.8:5.8;root.scale.setScalar(.87);box(root,10.8,.36,10.8,0x8795a6,0,-.17,0);for(let x=-4;x<=4;x+=2)for(let z=-4;z<=4;z+=2)box(root,1.95,.04,1.95,0x99a8b6,x,.025,z);for(const z of [-3.6,3.6])box(root,.2,1.2,4,0x586d82,0,.6,z);box(root,1.05,.18,2.2,0xb9b2a1,0,.12,0);for(const q of this.logic.pieces){const m=mesh(root,new THREE.CylinderGeometry(.46,.46,.12,24,1,false,0,Math.PI),mat(this.palette[q.color]),q.x,.18,q.z);m.rotation.y=q.half*Math.PI;box(root,1,.1,1,0x6a7e90,q.x,.07,q.z)}for(let h=0;h<2;h++){const m=ball(root,.38,0xf4bd54);this.hazards[s].push(m);for(let c=0;c<3;c++){const m=mesh(root,new THREE.CylinderGeometry(.29,.29,.13,18,1,false,0,Math.PI),mat(this.palette[c]),h===0?-.32:.32,.29,(c-1)*.6);m.rotation.y=h*Math.PI;this.banks[s][h].push(m)}}for(const id of this.logic.members[s]){const c=this.character(id,root);c.root.scale.setScalar(.7);const m=mesh(c.gear,new THREE.CylinderGeometry(.28,.28,.14,18,1,false,0,Math.PI),mat(0xffdd88),0,.83,.37);m.rotation.x=Math.PI/2;this.cargo.set(id,m)}}this.camPos.set(0,24,28);this.camLook.set(0,.4,0)}
private joinFx=[0,0]
 protected renderGame(_dt:number,now:number){for(let s=0;s<2;s++){if(this.started&&this.logic.points[s]>this.joinFx[s]){const m=this.banks[s][0][0];const v=m.getWorldPosition(new THREE.Vector3());this.particles.spawnConfetti(v.x,v.y+1,v.z,18)}this.joinFx[s]=this.logic.points[s];for(let h=0;h<2;h++){const q=this.logic.hazard(h,now);this.hazards[s][h].position.set(q.x,.45,q.z);this.hazards[s][h].scale.setScalar(1+.12*Math.sin(now*15));this.banks[s][h].forEach((m,c)=>{m.visible=this.logic.banks[s][h][c]>0;m.scale.y=1+Math.min(5,this.logic.banks[s][h][c])*.12})}for(const id of this.logic.members[s]){const p=this.logic.players[id];this.actor(id,p.x,.05,p.z,now);const m=this.cargo.get(id)!,v=this.logic.carry[id];m.visible=v>=0;if(v>=0)(m.material as THREE.MeshStandardMaterial).color.setHex(this.palette[v])}}this.snapshot(now,{teamOf:this.logic.teamOf,half:this.logic.half,carry:this.logic.carry,banks:this.logic.banks,points:this.logic.points,pieces:this.logic.pieces,stun:this.logic.stun})}
protected status(id:string){const v=this.logic.carry[id];return this.now<this.logic.stun[id]?'電球暈眩':v>=0?'帶著 '+['金','綠','粉'][v]+'色半片回中央':'去拾取半片'}
protected visual(id:string){const s=this.logic.teamOf[id],b=this.logic.banks[s];return {kind:'grid' as const,title:this.status(id)+'｜左右半片庫存',rows:2,cols:3,cells:b.flatMap(row=>row.map((n,c)=>({text:String(n),color:'#'+this.palette[c].toString(16)})))}}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'紅隊 '+this.logic.points[0]+'｜藍隊 '+this.logic.points[1])}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"232-crest-rendezvous",thumbnail:"🛡️",instructions:["各側拾取半片，帶回中央接合台。","相同色左右半片湊成一枚徽章，單人隊交替走兩側。","避開移動電球，時間到徽章多者勝。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
