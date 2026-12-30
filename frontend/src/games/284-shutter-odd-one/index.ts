import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"升降閘門找異類","觀察遮板間歇露出的水果。")}
private shutters:THREE.Group[]=[];private fruit:THREE.Group[][]=[];private palette=[0xe99478,0xe7be67,0x89bd8e,0xb6a0d4]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.rounds);this.arena(17,11,0xc5b59a);box(this.field,14,.35,5,0x889ba9,0,.1,-1.3);for(let i=0;i<4;i++){const x=(i-1.5)*3.3;const arr:THREE.Group[]=[];for(let k=0;k<4;k++){const g=new THREE.Group();this.field.add(g);g.position.set(x,.35,-1.9);const m=ball(g,.8,this.palette[k],0,.85,0);m.scale.set(k===2?.7:1,k===1?1.3:1,1);cylinder(g,.09,.3,0x779676,0,1.63,0);arr.push(g)}this.fruit.push(arr);const shutter=new THREE.Group();this.field.add(shutter);shutter.position.set(x,0,-.65);box(shutter,2.75,2.75,.45,0x71859a,0,1.75,0);for(let j=0;j<5;j++)box(shutter,2.6,.08,.05,0x9fadb8,0,.65+j*.5,.25);this.shutters.push(shutter);box(this.field,2.9,.2,2.9,0xcab797,x,.3,-1.9)}for(const [i,id] of this.logic.ids.entries())this.character(id,this.field,(i-(this.logic.ids.length-1)/2)*1.5,.05,3.5).root.scale.setScalar(.67);this.camPos.set(0,11,24);this.camLook.set(0,1.2,0)}
protected renderGame(_dt:number,now:number){const r=this.logic.round;for(let i=0;i<4;i++){const on=i<this.logic.size(),base=this.logic.kinds[r],odd=i===this.logic.odd[r],kind=odd&&r<3?(base+1)%4:base;this.shutters[i].visible=on;this.shutters[i].position.y=this.logic.lift(i,now)*3;this.fruit[i].forEach((g,k)=>{g.visible=on&&k===kind;g.scale.setScalar(odd&&r>=3?.68:1)})}for(const id of this.logic.ids)this.chars.get(id)!.setAnimation(id in this.logic.answers?'attack':'idle');this.snapshot(now,{round:r,phase:this.logic.phase(),size:this.logic.size(),revealed:this.logic.revealed,visible:Array.from({length:this.logic.size()},(_,i)=>({i,lift:this.logic.lift(i,now),kind:this.logic.lift(i,now)>.65?(i===this.logic.odd[r]&&r<3?(this.logic.kinds[r]+1)%4:this.logic.kinds[r]):-1,small:this.logic.lift(i,now)>.65&&r>=3&&i===this.logic.odd[r]})),answered:Object.keys(this.logic.answers)})}
protected status(id:string){return this.logic.revealed?'揭曉！':id in this.logic.answers?'已鎖定':'左右選擇異類｜按確認'}
protected visual(id:string){return {kind:'grid' as const,title:this.status(id),rows:1,cols:this.logic.size(),cells:Array.from({length:this.logic.size()},(_,i)=>({text:String(i+1),selected:this.logic.players[id].cursor===i,color:'#7088a0'}))}}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'第 '+(this.logic.round+1)+'/'+this.logic.rounds+' 輪｜'+(this.logic.revealed?'異類為 '+(this.logic.odd[this.logic.round]+1):'觀察升降閘門後的異類，答對越快越高分'),27)}

}
export default defineGame({gameId:"284-shutter-odd-one",thumbnail:"🔎",instructions:({rounds})=>["觀察遮板間歇露出的水果。","搖桿選異類、按確認，答對越快越高分。",(rounds?"共 "+rounds+" 輪，":"")+"累積得分最高者勝。"+((rounds??0)>3?"第 4 輪起改比尺寸。":"")],controller:{"type":"joystick","actionButton":"確認"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
