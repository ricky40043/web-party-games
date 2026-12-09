import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"移動車廂人口清點","搖桿探索車廂，計算移動乘客，不計行李。")}
private rigs=new Map<string,{root:THREE.Group;people:THREE.Group[];seats:THREE.Mesh[]}>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration, this.ctx.options?.decoys);for(const {p,group} of this.stationGrid(5.3,7.2)){const root=new THREE.Group();group.add(root);root.scale.setScalar(.52);box(root,5,.3,17,0xa6b7bc,0,-.15,0);const seats:THREE.Mesh[]=[];for(const x of [-2,2])for(let j=0;j<9;j++){const z=(j-4)*1.8;seats.push(box(root,.85,.4,1.25,0x7199b1,x,.2,z));box(root,.18,.8,1.25,0x7c8fa5,x+Math.sign(x)*.43,.65,z)}const people=this.logic.people.map(q=>{const g=new THREE.Group();root.add(g);if(q.kind){cylinder(g,.23,.5,0xc59a6d,0,.3,0);ball(g,.29,0xe4c59c,0,.79,0);for(const x of [-.12,.12])ball(g,.035,0x53647a,x,.81,.25)}else{box(g,.54,.6,.5,0xc59a6d,0,.3,0);box(g,.2,.13,.12,0x65788e,0,.66,0)}return g});this.character(p.id,root,0,.05,0).root.scale.setScalar(.84);this.rigs.set(p.id,{root,people,seats})}this.cameraForStations()}
protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id],r=this.rigs.get(id)!;this.actor(id,p.x,.05,p.z,now);r.people.forEach((g,i)=>{const q=this.logic.position(this.logic.people[i],now);g.position.set(q.x,.06,q.z);g.visible=Math.abs(q.z-p.z)<3.2});r.seats.forEach(m=>m.visible=Math.abs(m.position.z-p.z)<3.8);r.root.position.z=-p.z*.35}this.snapshot(now,{count:this.logic.count,visible:Object.fromEntries(this.logic.ids.map(id=>[id,this.logic.people.map((q,i)=>({...this.logic.position(q,now),kind:q.kind,i})).filter(q=>Math.abs(q.z-this.logic.players[id].z)<3.2)]))})}
protected status(id:string){return '你的計數 '+this.logic.count[id]+'｜按鍵加一、下推並按鍵減一'}
protected visual(id:string){return {kind:'text' as const,title:'乘客計數（不含行李）',text:String(this.logic.count[id]),color:'#f3ca80'}}
protected extraHud(g:CanvasRenderingContext2D){draw.text(g,this.now>=25?'正解 '+this.logic.total+' 位':'移動探索車廂｜辨認乘客與行李｜可增減計數',960,126,27,'#fef08a')}

}
export default defineGame({gameId:"277-train-census",thumbnail:"🚆",instructions:["搖桿探索車廂，計算移動乘客，不計行李。","按鍵加一；下推搖桿並按鍵減一。","時間到與正解最接近者勝。"],controller:{"type":"joystick","actionButton":"加／減計數"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
