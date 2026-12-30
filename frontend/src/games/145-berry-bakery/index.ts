import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder} from '@/sdk/expansion-round'
import {makeTeams} from '@/sdk/teams'
import {BakeryLogic,beltPhase,ingredientReady,type Ingredient} from './logic'
type Rig={root:THREE.Group;base:THREE.Group;cake:THREE.Group;trays:Record<Ingredient,THREE.Group[]>}
class Game extends ExpansionRound{
 private logic!:BakeryLogic;private rigs=new Map<string,Rig>();private held=new Map<string,{base:THREE.Group;berry:THREE.Group}>();private noticeAt=0
 constructor(ctx:GameContext){super(ctx,'草莓蛋糕工廠','抓取後放置｜蛋糕底先、草莓後')}
 private ingredient(parent:THREE.Object3D,kind:Ingredient){const g=new THREE.Group();parent.add(g);if(kind==='base'){cylinder(g,.48,.28,0xe8ae62,0,.14,0);cylinder(g,.49,.075,0xfff4df,0,.31,0)}else{const b=ball(g,.27,0xe94452,0,.28,0);b.scale.y=1.2;for(let i=0;i<5;i++){const a=i*Math.PI*2/5;const leaf=ball(g,.1,0x369857,Math.sin(a)*.12,.54,Math.cos(a)*.12);leaf.scale.y=.35}}return g}
 protected setup(){const groups=makeTeams(this.ctx.players.map(p=>p.id),2,this.ctx.random);this.logic=new BakeryLogic(groups,this.ctx.duration,(this.ctx.options?.mistakeMs ?? 550) / 1000)
 for(const [i,t] of groups.entries()){const root=new THREE.Group();root.position.x=i===0?-7.3:7.3;this.field.add(root);box(root,13.4,.5,12.6,0xf3dfc3,0,-.3,0);box(root,13.4,.16,.24,t.color,0,.1,6.2)
 const trays:Record<Ingredient,THREE.Group[]>={base:[],berry:[]};for(const [k,role] of (['base','berry'] as Ingredient[]).entries()){const x=k===0?-3.9:3.9;box(root,2.2,.65,8.2,0x354155,x,.35,-1.5);for(let j=0;j<13;j++)box(root,2,.06,.15,0x8291a0,x,.72,-5.3+j*.62);box(root,2.24,.08,3.15,0x72cba4,x,.78,-1.25);for(let j=0;j<1;j++){const g=this.ingredient(root,role);g.position.set(x,.78,-4+j*1.45);trays[role].push(g)}}
 cylinder(root,1.45,.14,0xf8fafc,0,.82,2.7);box(root,3.7,.76,2.3,0xb27c55,0,.38,2.7);const base=this.ingredient(root,'base');base.position.set(0,.91,2.7);base.visible=false
 const cake=new THREE.Group();root.add(cake);cake.position.set(0,.91,2.7);this.ingredient(cake,'base');const b=this.ingredient(cake,'berry');b.position.y=.32;cake.visible=false
 for(const [j,id] of t.members.entries()){const x=(j-(t.members.length-1)/2)*2.5;const c=this.character(id,root,x,0,5);c.root.scale.setScalar(.82);c.setFacing(Math.PI);const base=this.ingredient(c.root,'base'),berry=this.ingredient(c.root,'berry');for(const g of [base,berry]){g.position.set(0,.85,.65);g.visible=false}this.held.set(id,{base,berry})}
 this.rigs.set(t.id,{root,base,cake,trays})}
 this.camPos.set(0,30,31);this.camLook.set(0,0,.4)}
 private sync(){for(const p of this.ctx.players){const w=this.logic.workers[p.id],role=this.logic.role(p.id),k=this.logic.kitchens[this.logic.teamOf[p.id]];this.prompt(p.id,!role?'等候隊友交棒':w.held?'放置'+(role==='base'?'蛋糕底':'草莓'):'抓取'+(role==='base'?'蛋糕底':'草莓'),k.score+' 個蛋糕',!role||this.now<w.stunUntil)}}
 protected begin(){this.sync()}
 protected play(i:PlayerInput){if(i.inputType!=='press')return;const result=this.logic.press(i.playerId,this.now);if(!result)return;const rig=this.rigs.get(this.logic.teamOf[i.playerId])!;if(result==='miss'||result==='waste'){this.ctx.audio.fail();this.spark(i.playerId,rig.root.position.x,1,2.7,0xff6644,7)}else if(result==='cake'){this.ctx.audio.success();rig.cake.visible=true;rig.cake.userData.until=this.now+.5;this.spark(i.playerId,rig.root.position.x,1.5,2.7,0xffd24a,14)}else this.ctx.audio.tick();this.sync()}
 protected simulate(_dt:number,now:number){if(now>=this.noticeAt){this.noticeAt=now+.25;this.sync()}}
 protected renderGame(_dt:number,now:number){const phase=beltPhase(now);for(const [id,r] of this.rigs){const k=this.logic.kitchens[id];r.base.visible=k.base;if(now>=Number(r.cake.userData.until??0))r.cake.visible=false;for(const role of ['base','berry'] as Ingredient[])r.trays[role].forEach((g,i)=>{const f=(phase+i/5)%1;g.position.z=-5.15+f*7.5})}
 for(const [id,g] of this.held){const w=this.logic.workers[id];g.base.visible=w.held==='base';g.berry.visible=w.held==='berry';const c=this.chars.get(id)!;c.setAnimation(now<w.stunUntil?'hit':now-w.last<.23?'attack':'idle')}
 this.engine.canvas.dataset.previewBakery=JSON.stringify({players:this.ctx.players.map(p=>({held:this.logic.workers[p.id].held,role:this.logic.role(p.id),stunUntil:this.logic.workers[p.id].stunUntil,team:this.logic.teamOf[p.id]})),kitchens:this.logic.kitchens,ready:ingredientReady(now),now})}
 protected scores(){return this.logic.scores()}
 protected teams(){return this.logic.teamOf}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>[p.id,this.logic.kitchens[this.logic.teamOf[p.id]].score+' 個蛋糕']))}
 protected disconnect(id:string){this.logic.disconnect(id);this.sync()}
 protected reconnect(id:string){this.logic.reconnect(id);this.sync()}
 protected extraHud(g:CanvasRenderingContext2D){const k=Object.values(this.logic.kitchens);draw.statusLine(g,'紅 '+k[0].score+' ｜ 藍 '+k[1].score+' ｜ '+(ingredientReady(this.now)?'可抓取！':'等待食材'),32,'',ingredientReady(this.now)?'#86efac':'#fef08a')}
}
export default defineGame({gameId:'145-berry-bakery',thumbnail:'🍰',instructions:['紅藍兩隊合作，依手機顯示的食材角色，等大螢幕提示可抓取時按鍵抓取。','再次按鍵放置：蛋糕底先放，草莓後放，才能完成蛋糕。抓空會停頓，放錯會報廢。','每隊一次只能抓放一種食材，同角色多人輪流、單人隊交替兩種食材，30秒完成最多蛋糕的隊伍獲勝。'],controller:{type:'single-button',label:'抓取／放置'},scoring:{unit:'團隊分'},create:ctx=>new Game(ctx)})
