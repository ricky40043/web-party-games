import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"失蹤公仔觀察賽","前5秒觀察七款公仔。")}
private models:THREE.Group[]=[];private options:THREE.Group[]=[];private names=['紅方','藍球','黃塔','綠柱','紫環','橙錐','白星','粉鑽'];private colors=[0xe77d78,0x62a7de,0xe7c76c,0x7bbf9a,0xa995d6,0xf1a362,0xe9e4d5,0xdb9bbb]
private model(g:THREE.Group,i:number){const shapes=[()=>new THREE.BoxGeometry(.8,.8,.8),()=>new THREE.SphereGeometry(.5,14,10),()=>new THREE.CylinderGeometry(.22,.5,1.05,6),()=>new THREE.CylinderGeometry(.4,.4,1,8),()=>new THREE.TorusGeometry(.38,.17,10,24),()=>new THREE.ConeGeometry(.5,1.1,8),()=>new THREE.DodecahedronGeometry(.52),()=>new THREE.OctahedronGeometry(.6)];mesh(g,shapes[i](),mat(this.colors[i]),0,.7,0);for(const x of [-.13,.13])ball(g,.065,0x34445a,x,.8,.42);cylinder(g,.58,.12,0x53667d,0,.06,0)}
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.rounds);this.arena(18,12,0x546b88);box(this.field,5.8,.35,3.4,0x9eb2c6,0,.15,-3);for(let i=0;i<8;i++){const g=new THREE.Group();this.field.add(g);g.position.set(0,.32,-3);this.model(g,i);g.scale.setScalar(2.2);this.models.push(g);const o=new THREE.Group();this.field.add(o);o.position.set((i%4-1.5)*2.4,.15,Math.floor(i/4)*2.25-.6);this.model(o,i);this.options.push(o)}for(const [i,id] of this.logic.ids.entries())this.character(id,this.field,(i-(this.logic.ids.length-1)/2)*1.55,.08,4.8).root.scale.setScalar(.72);this.camPos.set(0,14,23);this.camLook.set(0,1,0)}
protected renderGame(_dt:number,now:number){const t=this.logic.phase(now),seq=this.logic.sequences[this.logic.round],show=t<5,at=Math.min(6,Math.floor(t/5*7));this.models.forEach((m,i)=>{m.visible=show&&i===seq[at];m.rotation.y=now*.55});this.options.forEach((m,i)=>{m.visible=!show;m.scale.setScalar(t>=11&&i===this.logic.missing[this.logic.round]?1.3:1)});for(const id of this.logic.ids)this.chars.get(id)!.setAnimation(this.logic.players[id].answered===this.logic.round?'attack':'idle');this.snapshot(now,{round:this.logic.round,phase:t,shown:show?seq[at]:-1})}
protected status(id:string){return this.logic.phase()<5?'觀察公仔':this.logic.players[id].answered===this.logic.round?'已鎖定':'選缺席公仔'}
protected visual(id:string){const t=this.logic.phase();if(t<5)return {kind:'text' as const,title:'觀察',text:this.names[this.logic.sequences[this.logic.round][Math.min(6,Math.floor(t/5*7))]]};return {kind:'grid' as const,title:this.status(id),rows:2,cols:4,cells:this.names.map((text,i)=>({text,color:'#'+this.colors[i].toString(16).padStart(6,'0'),selected:this.logic.players[id].cursor===i}))}}
protected extraHud(g:CanvasRenderingContext2D){const t=this.logic.phase();draw.text(g,'第 '+(this.logic.round+1)+'/'+this.logic.rounds+' 輪｜'+(t<5?'觀察':t<11?'找缺席者':'答案：'+this.names[this.logic.missing[this.logic.round]]),960,126,27,'#fef08a')}

}
export default defineGame({gameId:"217-missing-mascot",thumbnail:"🧩",instructions:["前5秒觀察七款公仔。","選出缺席的公仔並確認。","三輪依答對速度計分。"],controller:{"type":"joystick","actionButton":"確認"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
