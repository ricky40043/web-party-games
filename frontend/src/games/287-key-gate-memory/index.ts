import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"古堡鑰匙推理","輪到自己時先選鑰匙再選門。")}
private doors:THREE.Group[]=[];private keys:THREE.Group[]=[];private palette=[0xe49c88,0x89bddd,0xe4c26d,0x98c79e,0xb4a1cf,0x9bbcc5,0xc4a281,0xdda9b8,0x95a6c5]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.turnSeconds);this.arena(17,12,0xa79b91);box(this.field,16,3.9,.35,0x6c8096,0,1.9,-4.7);const n=this.logic.keys.length,w=Math.min(2.1,14/n);for(let i=0;i<n;i++){const g=new THREE.Group();this.field.add(g);g.position.set((i-(n-1)/2)*w,.05,-3.8);box(g,w*.91,2.85,.4,0xc6ac82,0,1.43,0);box(g,w*.72,2.43,.46,0x718397,0,1.22,.16);ball(g,.12,0xe5c472,w*.23,1.1,.45);this.doors.push(g)}for(let i=0;i<this.logic.keyCount;i++){const g=new THREE.Group();this.field.add(g);g.position.set((i-(this.logic.keyCount-1)/2)*1.5,.05,.1);cylinder(g,.34,.18,this.palette[i],0,.8,0);box(g,.14,.18,.85,this.palette[i],0,.8,.45);box(g,.42,.18,.14,this.palette[i],.14,.8,.8);this.keys.push(g)}this.characters(.75);this.camPos.set(0,16,24);this.camLook.set(0,.8,0)}
protected renderGame(_dt:number,now:number){this.doors.forEach((g,i)=>{g.children[1].rotation.y=this.logic.closed[i]?1.35:0});this.keys.forEach((g,i)=>{g.position.y=i===this.logic.pick?.4:.05;g.rotation.y=now*.5+i});for(const [i,id] of this.logic.ids.entries()){const p=this.logic.players[id];this.actor(id,(i-(this.logic.ids.length-1)/2)*1.5,.05,id===this.logic.current()?2.1:4,now);if(p.score>0)this.chars.get(id)!.root.position.z=-5}this.snapshot(now,{current:this.logic.current(),pick:this.logic.pick,closed:this.logic.closed,failed:this.logic.failed,keyCount:this.logic.keyCount,turnAt:this.logic.turnAt})}
protected status(id:string){return this.logic.players[id].score>0?'成功逃出':id!==this.logic.current()?'觀察已嘗試組合':this.logic.pick<0?'選鑰匙並確認':'選門並確認'}
protected visual(id:string){const p=this.logic.players[id],active=id===this.logic.current();return {kind:'grid' as const,title:this.status(id),rows:1,cols:this.logic.pick<0?this.logic.keyCount:this.logic.keys.length,cells:Array.from({length:this.logic.pick<0?this.logic.keyCount:this.logic.keys.length},(_,i)=>({text:(this.logic.pick<0?'鑰':'門')+(i+1),selected:active&&p.cursor===i,muted:this.logic.pick>=0&&(this.logic.closed[i]||this.logic.failed.includes(this.logic.pick+':'+i))}))}}
protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'輪流試鑰匙與門｜失敗組合 '+this.logic.failed.map(v=>v.split(':').map(x=>Number(x)+1).join('→')).slice(-8).join('　'),960,126,24,'#fef08a')}

}
export default defineGame({gameId:"287-key-gate-memory",thumbnail:"🔑",instructions:["輪到自己時先選鑰匙再選門。","記住其他人的失敗組合。","正確配對可逃出，依先後排名。"],controller:{"type":"joystick","actionButton":"確認"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
