import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"疊塔生物計數","只計畫面經過的棕色生物，藍色不算。")}
private stacks:THREE.Group[]=[];private floors:THREE.Mesh[]=[];private signs:THREE.Group[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.spawnSeconds);this.arena(17,13,0x9dbd98);for(let i=0;i<3;i++)this.floors.push(box(this.field,16,.06,1.65,i%2?0xc9b798:0xd1c4a4,0,.025,-3+i*2));for(let j=0;j<9;j++){const x=(j-4)*1.8;box(this.field,.14,1.15,.15,0x9f805e,x,.58,-5.2);ball(this.field,.46,0x77a78b,x,1.45,-5.2)}for(const q of this.logic.stacks){const g=new THREE.Group();this.field.add(g);for(const [i,kind] of q.kinds.entries()){const r=new THREE.Group();g.add(r);r.position.y=i*.58;const m=ball(r,.36,kind?0xc89b69:0x769bb7,0,.37,0);m.scale.set(1,.88,.8);if(kind){for(const x of [-.16,.16]){ball(r,.08,0xeee9db,x,.43,.26);ball(r,.035,0x45546b,x,.43,.325)}for(const x of [-.22,.22])box(r,.19,.13,.3,0x916c50,x,.09,.06)}else{box(r,.6,.23,.56,0x567d9a,0,.42,0);for(const x of [-.29,.29])box(r,.12,.12,.6,0xb5cbd6,x,.17,0)}}this.stacks.push(g)}for(const [i,id] of this.logic.ids.entries()){const x=(i-(this.logic.ids.length-1)/2)*1.45;const sign=new THREE.Group();this.field.add(sign);sign.position.set(x,.05,4.3);box(sign,1.2,.16,1.2,0x798c9c);this.character(id,sign,0,.13,0).root.scale.setScalar(.7);this.signs.push(sign)}this.camPos.set(0,14,25);this.camLook.set(0,1.1,0)}
protected renderGame(_dt:number,now:number){this.stacks.forEach((g,i)=>{const q=this.logic.stacks[i],x=-8.6+(now-q.at)*q.speed;g.visible=now>=q.at&&x<=8.6;g.position.set(x,.08+Math.abs(Math.sin(now*12+i))*.06,-3+q.lane*2);g.rotation.y=.14*Math.sin(now*7+i)});this.floors.forEach(m=>m.visible=true);for(const [i,id] of this.logic.ids.entries()){this.signs[i].rotation.y=0;this.chars.get(id)!.setAnimation(now-this.logic.players[id].last<.15?'attack':'idle')}this.snapshot(now,{stacks:this.logic.stacks.map((q,i)=>({i,at:q.at,lane:q.lane,kinds:q.kinds,speed:q.speed})).filter(q=>q.at<=now&&-8.6+(now-q.at)*q.speed<=8.6),count:this.logic.count})}
protected status(id:string){return '你的計數 '+this.logic.count[id]+'｜只數棕色生物，不可扣回'}
protected visual(id:string){return {kind:'text' as const,title:'只計棕色生物',text:String(this.logic.count[id]),color:'#f2cc81'}}
protected extraHud(g:CanvasRenderingContext2D){draw.text(g,this.now>=30?'正解 '+this.logic.total+' 隻':this.now>=27?'最後3秒補計｜不能減少':'棕色才計數｜藍色干擾者不算｜堆疊逐隻數',960,126,28,'#fef08a')}

}
export default defineGame({gameId:"273-stacked-critter-count",thumbnail:"🔢",instructions:["只計畫面經過的棕色生物，藍色不算。","堆疊生物逐隻按計數＋1，不可扣回。","最後3秒補計，最接近正確值者勝。"],controller:{"type":"joystick","actionButton":"計數＋1"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
