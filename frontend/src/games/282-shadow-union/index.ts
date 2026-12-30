import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"雙輪剪影合成","左右選擇八種輪廓之一，按疊合。")}
private panels:THREE.Mesh[][][]=[];private targets:THREE.Mesh[]=[];private wheels:THREE.Group[][]=[];private labels=['左輪','右輪']
private mask(m:THREE.Mesh[],bits:number,color:number){m.forEach((q,i)=>{(q.material as THREE.MeshStandardMaterial).color.setHex(bits&(1<<i)?color:0x53667d)})}
private grid(root:THREE.Object3D,x:number,y:number,z:number,step:number){return Array.from({length:16},(_,i)=>box(root,step*.9,.13,step*.9,0x53667d,x+(i%4-1.5)*step,y,z+(Math.floor(i/4)-1.5)*step))}
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration, this.ctx.options?.winPoints);this.arena(19,13,0x445773);box(this.field,18,3.4,.3,0x71889e,0,1.7,-6);this.targets=this.grid(this.field,0,.2,-4.4,.61);for(let s=0;s<2;s++){const root=new THREE.Group();root.position.x=s===0?-4.7:4.7;this.field.add(root);box(root,8.4,.3,7.6,0x8e9eab,0,-.05,.5);const a=[this.grid(root,-2.15,.25,-.1,.65),this.grid(root,2.15,.25,-.1,.65),this.grid(root,0,.25,2.6,.56)];this.panels.push(a);const w:THREE.Group[]=[];for(const x of [-2.15,2.15]){const g=new THREE.Group();root.add(g);g.position.set(x,.05,-.1);for(let i=0;i<8;i++){const t=i*Math.PI/4;ball(g,.11,0xd0b979,Math.sin(t)*1.7,.25,Math.cos(t)*1.7)}w.push(g)}this.wheels.push(w);for(const [i,id] of this.logic.members[s].entries())this.character(id,root,(i-(this.logic.members[s].length-1)/2)*1.4,.08,4.5).root.scale.setScalar(.68)}this.camPos.set(0,22,25);this.camLook.set(0,.25,0)}
private selected(s:number,r:number){const a=this.logic.choices[s][r];if(a>=0)return a;const id=this.logic.members[s].find(id=>this.logic.role(id)===r);return id?this.logic.players[id].cursor:0}
protected renderGame(_dt:number,now:number){this.mask(this.targets,this.logic.target(),0xf3d298);for(let s=0;s<2;s++){const a=this.selected(s,0),b=this.selected(s,1),x=this.logic.shapes[0][a],z=this.logic.shapes[1][b];this.mask(this.panels[s][0],x,0x82c5d6);this.mask(this.panels[s][1],z,0xe4a78b);this.mask(this.panels[s][2],x|z,0xa9d6ac);this.wheels[s][0].rotation.y=a*Math.PI/4;this.wheels[s][1].rotation.y=b*Math.PI/4;for(const id of this.logic.members[s])this.chars.get(id)!.setAnimation(now-this.logic.players[id].last<.2?'attack':'idle')}this.snapshot(now,{round:this.logic.round,shapes:this.logic.shapes,target:this.logic.target(),choices:this.logic.choices,teamOf:this.logic.teamOf,roles:Object.fromEntries(this.logic.ids.map(id=>[id,this.logic.role(id)])),settled:this.logic.settled})}
protected status(id:string){return this.logic.settled?'本輪完成':this.labels[this.logic.role(id)]+'｜左右選輪廓，按疊合'}
protected visual(id:string){const p=this.logic.players[id],r=this.logic.role(id),v=this.logic.shapes[r][p.cursor],t=this.logic.target(),cells=(bits:number)=>Array.from({length:16},(_,i)=>({text:'',color:bits&(1<<i)?'#c9d7c5':'#485c74'}));return {kind:'grid' as const,title:this.status(id)+' '+(p.cursor+1)+'/8',rows:4,cols:4,cells:cells(v),comparison:cells(t)}}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'紅 '+this.logic.points[0]+'｜藍 '+this.logic.points[1]+'｜第 '+(this.logic.round+1)+'/5 輪｜兩輪廓聯集符合目標',26)}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"282-shadow-union",thumbnail:"🌓",instructions:["左右選擇八種輪廓之一，按疊合。","兩個輪盤圖案聯集要等於目標；錯誤可重新選。","先達指定分數或五輪最高分勝。"],controller:{"type":"joystick","actionButton":"疊合"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
