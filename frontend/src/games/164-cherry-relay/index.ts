import { createTree } from '@/sdk/three/stage'
import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,mesh,mat,cylinder} from '@/sdk/expansion-round'
import {gripPins} from '@/animations/holds'
import {Logic} from './logic'
type TeamId='red'|'blue'
type Rig={root:THREE.Group;fruit:THREE.Group;ropes:THREE.Group[];basket:THREE.Group;lamp:THREE.Mesh}
const LABELS=['抓取','傳出','接住','放籃']
class Game extends ExpansionRound{
 private logic!:Logic;private rigs=new Map<TeamId,Rig>();private nextPrompt=0
 constructor(ctx:GameContext){super(ctx,'盪繩櫻桃接力','看準擺盪時機｜四步完成接力')}
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.handoffMs ?? 2250) / 1000);for(const [i,team] of (['red','blue'] as const).entries()){const root=new THREE.Group();root.position.x=i===0?-6.6:6.6;this.field.add(root);box(root,12.4,.35,11,0x527952,0,-.21,0);const color=i===0?0xf45572:0x438fe9;box(root,12,.05,.25,color,0,.04,4.9);for(const x of [-5.5,5.5]){cylinder(root,.23,5.4,0x8b603a,x,2.7,-1);root.add(createTree(x,-3.6,1.4))}box(root,11.3,.25,.25,0x79563a,0,5.1,-1)
 const ropes:THREE.Group[]=[];for(const x of [-2.7,2.7]){const rope=new THREE.Group();root.add(rope);rope.position.set(x,5,-1);cylinder(rope,.055,3.6,0xd3b88a,0,-1.8,0);box(rope,.62,.15,.46,0x996f48,0,-3.65,0);ropes.push(rope)}
 const basket=new THREE.Group();root.add(basket);basket.position.set(4.6,.1,1.5);cylinder(basket,.84,.66,0xb98a51,0,.33,0);const ring=mesh(basket,new THREE.TorusGeometry(.84,.075,6,28),mat(0xe9c68a),0,.71,0);ring.rotation.x=Math.PI/2;const fruit=new THREE.Group();root.add(fruit);ball(fruit,.33,0xdc354f,-.21,0,0);ball(fruit,.33,0xec5267,.21,0,0);cylinder(fruit,.035,.56,0x5da54e,0,.34,0);const lamp=ball(root,.30,0x607065,0,2.4,1.4);this.rigs.set(team,{root,fruit,ropes,basket,lamp})
 const members=this.logic.kitchens[team].members;for(const id of members){const c=this.character(id,root,0,0,3.6);c.root.scale.setScalar(.66)}}this.camPos.set(0,25,30);this.camLook.set(0,1.6,0)}
 private sync(){for(const p of this.ctx.players){const t=this.logic.teamOf[p.id],k=this.logic.kitchens[t],active=this.logic.active(t)===p.id;this.prompt(p.id,active?LABELS[k.stage]+'！':'等待接力',k.score+' 分',!active)}}
 protected begin(){this.sync()}
 protected play(i:PlayerInput){if(i.inputType==='press'){if(this.logic.press(i.playerId,this.now))this.ctx.audio.success();else this.ctx.audio.fail();this.sync()}}
 protected simulate(dt:number,now:number){this.logic.step(dt,now);if(now>=this.nextPrompt){this.nextPrompt=now+.25;this.sync()}}
 protected disconnect(id:string){this.logic.connect(id,false);this.sync()}
 protected reconnect(id:string){this.logic.connect(id,true);this.sync()}
 protected renderGame(_dt:number,now:number){for(const [team,r] of this.rigs){const k=this.logic.kitchens[team],members=k.members,next=members[(k.turn+1)%members.length];const a=Math.sin(now*Math.PI*2)*.38;r.ropes[0].rotation.z=a;r.ropes[1].rotation.z=-a;const ready=this.logic.ready(team,now);(r.lamp.material as THREE.MeshStandardMaterial).color.setHex(ready?0x86efac:0x546477)
 const start=k.turn%members.length,idx=(start+1)%members.length;for(const [j,id] of members.entries()){const c=this.chars.get(id)!;const hand=j===start||j===idx;if(hand){const slot=j===start?0:1,angle=r.ropes[slot].rotation.z;c.root.position.set((slot===0?-2.7:2.7)+Math.sin(angle)*3.6-.14,5-Math.cos(angle)*3.6, -1);c.setRole('hang');c.setFacing(Math.PI/2);c.setAnimation(j===start&&k.stage===2&&now-k.last<.5?'throw':'idle');const grip=gripPins(c,r.ropes[slot],-2.42,-2.58);c.pin(c.currentAction==='throw'?{leftHand:grip.leftHand}:grip)}else{c.pin(null);c.setRole(null);c.setFacing(0);c.root.position.set((j-(members.length-1)/2)*1.5,0,3.6);c.setAnimation('idle')}}
 const f=Math.max(0,Math.min(1,(now-k.last)/.55));if(k.stage===0)r.fruit.position.set(-4.1,3.4-.8*Math.sin(now*Math.PI*2),-1);else if(k.stage===1)r.fruit.position.set(-2.7+Math.sin(a)*3.6,1.85,-.65);else if(k.stage===2)r.fruit.position.set(-2.7+5.4*f,2+Math.sin(f*Math.PI)*1.6,-.65);else r.fruit.position.set(2.7-Math.sin(a)*3.6,1.85,-.65);r.fruit.scale.setScalar(.65+k.size*.24);r.basket.scale.y=1+Math.min(.5,k.score*.02);r.root.userData.next=next}
 this.engine.canvas.dataset.previewCherry=JSON.stringify({players:this.ctx.players.map(p=>({team:this.logic.teamOf[p.id],active:this.logic.active(this.logic.teamOf[p.id])===p.id})),ready:{red:this.logic.ready('red',now),blue:this.logic.ready('blue',now)},kitchens:this.logic.kitchens,now})}
 protected scores(){return this.logic.scores()}
 protected teams(){return this.logic.teamOf}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>[p.id,this.logic.kitchens[this.logic.teamOf[p.id]].score+' 分']))}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'紅隊 '+LABELS[this.logic.kitchens.red.stage]+' ｜ 藍隊 '+LABELS[this.logic.kitchens.blue.stage]+' ｜ 綠燈時按鍵',960,126,27,'#fef08a')}
}
export default defineGame({gameId:"164-cherry-relay",thumbnail:"🍒",instructions:["按大螢幕顯示的綠色時機窗抓取櫻桃。","抓取者再按拋出，接力隊友抓住後放進籃子，四步完成得分；大小不同使時機窗改變。","每完成一組輪換角色，單人隊自行完成四步；30秒最高隊分勝。"],controller:{"type":"single-button","label":"抓／傳／接／放"},scoring:{unit:"團隊分"},create:ctx=>new Game(ctx)})
