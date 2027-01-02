import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"雙端繩索造型","看範例的釘板路徑。")}
private roots:THREE.Group[]=[];private ropes:THREE.Mesh[][]=[[],[]];private dots:THREE.Mesh[][]=[[],[]];private ends:THREE.Mesh[][]=[[],[]];private pattern:THREE.Mesh[]=[]
private coord(i:number){return new THREE.Vector3((i%3-1)*1.6,.45,(Math.floor(i/3)-1)*1.6)}
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.goal);for(let s=0;s<2;s++){const root=new THREE.Group();root.position.x=s===0?-4.1:4.1;this.field.add(root);this.roots.push(root);box(root,6,.55,6,0xd6b8a3,0,-.05,0);box(root,5.6,.18,5.6,s===0?0xc98892:0x86b4d4,0,.25,0);for(let i=0;i<9;i++){const p=this.coord(i);cylinder(root,.09,.5,0xdce4e8,p.x,.55,p.z);this.dots[s].push(ball(root,.17,0xf2cb75,p.x,.84,p.z))}for(let j=0;j<3;j++)this.ropes[s].push(cylinder(root,.075,1,0xfff3d7));for(let j=0;j<2;j++)this.ends[s].push(ball(root,.23,j===0?0xeee1a1:0x82d0c7));for(const [i,id] of this.logic.members[s].entries())this.character(id,root,(i-(this.logic.members[s].length-1)/2)*1.25,.05,3.5).root.scale.setScalar(.65)}for(let j=0;j<3;j++)this.pattern.push(cylinder(this.field,.055,1,0xf9cf76));this.camPos.set(0,19,22);this.camLook.set(0,.3,-.8)}
private line(m:THREE.Mesh,a:THREE.Vector3,b:THREE.Vector3){const d=b.clone().sub(a);m.position.copy(a.clone().add(b).multiplyScalar(.5));m.scale.y=d.length();m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize())}
protected renderGame(_dt:number,now:number){const pat=this.logic.patterns[this.logic.round];for(let j=0;j<3;j++){const a=this.coord(pat[j]).multiplyScalar(.56).add(new THREE.Vector3(0,.1,-5)),b=this.coord(pat[j+1]).multiplyScalar(.56).add(new THREE.Vector3(0,.1,-5));this.line(this.pattern[j],a,b)}for(let s=0;s<2;s++){const t=this.logic.teams[s];this.ropes[s].forEach((m,j)=>{m.visible=j+1<t.path.length;if(m.visible)this.line(m,this.coord(t.path[j]),this.coord(t.path[j+1]))});this.ends[s].forEach((m,j)=>m.position.copy(this.coord(t.ends[j])).add(new THREE.Vector3(0,.28,0)));this.dots[s].forEach((m,j)=>(m.material as THREE.MeshStandardMaterial).color.setHex(t.path.includes(j)?0x8cdbb7:0xf2cb75));this.roots[s].rotation.y=0;for(const id of this.logic.members[s])this.chars.get(id)!.setAnimation(now-this.logic.players[id].last<.2?'attack':'idle')}this.snapshot(now,{round:this.logic.round,pattern:pat,teams:this.logic.teams,teamOf:this.logic.teamOf,active:this.logic.members.map((_,s)=>this.logic.active(s)),settled:this.logic.settled})}
protected status(id:string){const s=this.logic.teamOf[id];return this.logic.settled?'本輪完成':this.logic.active(s)===id?'輪到你鎖定端點':'等待隊友'}
protected visual(id:string){const s=this.logic.teamOf[id],t=this.logic.teams[s],p=this.logic.patterns[this.logic.round];return {kind:'grid' as const,title:this.status(id)+'｜範例 '+p.map(n=>n+1).join('→'),rows:3,cols:3,cells:Array.from({length:9},(_,i)=>({text:String(i+1),selected:this.logic.players[id].cursor===i,color:t.path.includes(i)?'#79c8a5':'#697e96'}))}}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'第 '+(this.logic.round+1)+'/5 輪｜紅 '+this.logic.teams[0].score+' 藍 '+this.logic.teams[1].score)}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"237-string-pattern",thumbnail:"🧵",instructions:({goal})=>["看範例的釘板路徑。","隊員輪流鎖定端點，依序完成轉折；錯誤需重來。","先完成"+(goal?" "+goal+" 個造型":"指定造型數")+"的隊伍勝。"],controller:{"type":"joystick","actionButton":"鎖定端點"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
