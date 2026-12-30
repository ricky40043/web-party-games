import { createTree } from '@/sdk/three/stage'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"橡果箱秤重競賽","移到木箱旁按提起，手機顯示重量訊號。")}
private crates:THREE.Group[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.crateLimit);this.arena(14,14,0x88ae82);for(const x of [-6.5,6.5])for(const z of [-5.7,5.7]){this.field.add(createTree(x,z,z>0?.56:.88))}for(let s=0;s<2;s++){const x=s===0?-5.4:5.4;box(this.field,1.6,.10,11.6,s===0?0xd98979:0x80b8d8,x,.04,0);box(this.field,1.9,.55,2.4,0xb28d5f,x,.35,-3.9);for(let j=0;j<5;j++)cylinder(this.field,.15,.15,0x9d7048,x+(j%2-.5)*.5,.75,-4.5+Math.floor(j/2)*.4)}for(let j=0;j<this.logic.crates.length;j++){const g=new THREE.Group();this.field.add(g);box(g,.65,.6,.65,0xb48955,0,.3,0);for(const x of [-.23,.23])box(g,.10,.62,.67,0xd3ae78,x,.3,0);box(g,.26,.06,.09,0x63758a,0,.64,0);this.crates.push(g)}this.characters(.74);this.camPos.set(0,21,23);this.camLook.set(0,.5,0)}
protected renderGame(_dt:number,now:number){this.logic.crates.forEach((q,i)=>{const m=this.crates[i];m.visible=!q.gone;if(q.owner){const p=this.logic.players[q.owner];m.position.set(p.x,.61,p.z+.4)}else m.position.set(q.x,0,q.z)});for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,.05,p.z,now)}this.snapshot(now,{teamOf:this.logic.teamOf,count:this.logic.count,crates:this.logic.crates.map(q=>({x:q.x,z:q.z,owner:q.owner,gone:q.gone}))})}
protected status(id:string){const q=this.logic.held(id);return q?'重量訊號 '+q.value+'/9｜放棄或交箱':'已交 '+this.logic.count[this.logic.teamOf[id]]+'/'+this.logic.crateLimit+' 箱｜找新箱'}
protected visual(id:string){return {kind:'text' as const,title:'私人秤重訊號',text:this.status(id),color:'#e3ba7f'}}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'紅隊 '+this.logic.count[0]+'/'+this.logic.crateLimit+' 箱　｜　藍隊 '+this.logic.count[1]+'/'+this.logic.crateLimit+' 箱',27)}
 protected details() {
  const g = this.logic
  const totals = g.members.map((ids, side) => (side === 0 ? '紅隊 ' : '藍隊 ') + ids.reduce((sum, id) => sum + g.players[id].score, 0) + ' 顆橡果')
  return Object.fromEntries(g.ids.map(id => [id, totals[g.teamOf[id]]]))
 }
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"221-acorn-crates",thumbnail:"🌰",instructions:["移到木箱旁按提起，手機顯示重量訊號。","可以放棄，或搬回己方收集區放下。","每隊有交箱上限，總橡果最多勝。"],controller:{"type":"joystick","actionButton":"提起／放下"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
