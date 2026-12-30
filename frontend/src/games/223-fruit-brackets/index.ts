import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"水果框選默契賽","在6×5盤找與2×2範例相同的水果。")}
private board:THREE.Group[]=[];private pattern:THREE.Group[]=[];private reticles=new Map<string,THREE.Mesh>();private names=['🍎','🍋','🍇','🍐','🍓'];private colors=[0xe47c75,0xeac961,0xa991d2,0x87c98b,0xf29b93]
private fruit(root:THREE.Group){for(let k=0;k<5;k++){const g=new THREE.Group();root.add(g);if(k===2){for(let j=0;j<4;j++)ball(g,.15,this.colors[k],(j%2-.5)*.24,.26+Math.floor(j/2)*.24,0)}else{const m=ball(g,.32,this.colors[k],0,.35,0);m.scale.set(k===1?1.15:1,k===3?1.4:1,1)}box(g,.12,.06,.25,0x63996e,.06,.7,0).rotation.y=.5;g.visible=false}}
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.winPoints);this.arena(14.5,12,0x74b265);box(this.field,8.4,.35,7.2,0xe7d7b1,0,.12,0);for(let i=0;i<30;i++){const g=new THREE.Group();this.field.add(g);g.position.set((i%6-2.5)*1.3,.32,(Math.floor(i/6)-2)*1.3);box(g,1.16,.06,1.16,0xf5e8ce);this.fruit(g);this.board.push(g)}for(let i=0;i<4;i++){const g=new THREE.Group();this.field.add(g);g.position.set((i%2-.5)*1.25,.4,-4.7+Math.floor(i/2)*1.1);this.fruit(g);this.pattern.push(g)}for(const [j,id] of this.logic.ids.entries()){const r=mesh(this.field,new THREE.TorusGeometry(.5+j*.025,.036,6,24),mat(this.ctx.player(id)?.hex??'#ffffff'));r.rotation.x=Math.PI/2;this.reticles.set(id,r);this.character(id,this.field,(j-(this.logic.ids.length-1)/2)*1.5,.1,4.9).root.scale.setScalar(.62)}this.camPos.set(0,23,22);this.camLook.set(0,.2,-.4)}
protected renderGame(_dt:number,now:number){const a=this.logic.board[this.logic.round],p=this.logic.patterns[this.logic.round];this.board.forEach((g,i)=>g.children.forEach((m,j)=>m.visible=j===0||j-1===a[i]));this.pattern.forEach((g,i)=>g.children.forEach((m,j)=>m.visible=j===p[i]));for(const id of this.logic.ids){const p=this.logic.players[id],r=this.reticles.get(id)!;r.visible=this.logic.role(id)>=0;r.position.set((p.cursor%6-2.5)*1.3,.91,(Math.floor(p.cursor/6)-2)*1.3);this.chars.get(id)!.setAnimation(now-p.last<.2?'attack':'idle')}this.snapshot(now,{round:this.logic.round,board:a,pattern:p,points:this.logic.points,teamOf:this.logic.teamOf,locks:this.logic.locks,roles:Object.fromEntries(this.logic.ids.map(id=>[id,this.logic.role(id)])),settled:this.logic.settled})}
protected status(id:string){const r=this.logic.role(id);return this.logic.settled?'本輪已得分':r===0?'選左上角':r===1?'選右下角':'幫隊友找圖案'}
protected visual(id:string){const p=this.logic.patterns[this.logic.round],b=this.logic.board[this.logic.round];return {kind:'grid' as const,title:this.status(id)+'｜範例 '+p.slice(0,2).map(v=>this.names[v]).join('')+' / '+p.slice(2).map(v=>this.names[v]).join(''),rows:5,cols:6,cells:b.map((v,i)=>({text:this.names[v],selected:this.logic.players[id].cursor===i,color:'#e6d6b2'}))}}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'第 '+(this.logic.round+1)+'/5 輪｜紅隊 '+this.logic.points[0]+'　藍隊 '+this.logic.points[1],27)}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"223-fruit-brackets",thumbnail:"🍓",instructions:["在6×5盤找與2×2範例相同的水果。","隊友分別選左上及右下角並鎖定；單人隊依序選兩角。","五輪先達指定分數勝。"],controller:{"type":"joystick","actionButton":"鎖定角落"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
