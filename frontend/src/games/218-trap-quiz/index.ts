import { duelLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"記憶陷落問答","先記住三種物件的數量。")}
private parade:THREE.Group[]=[];private tiles:THREE.Group[]=[];private names=['蘋果','水滴','星塊']
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.rounds);this.arena(17,13,0x52647d);box(this.field,13,.28,3.1,0x9caec1,0,.17,-3.6);for(let k=0;k<3;k++){const p=new THREE.Group();this.field.add(p);if(k===0){ball(p,.46,0xed827a,0,.5,0);box(p,.07,.25,.06,0x7a614c,0,.94,0)}else if(k===1){const m=ball(p,.36,0x76b8e5,0,.5,0);m.scale.y=1.4}else mesh(p,new THREE.OctahedronGeometry(.52),mat(0xf0cd68),0,.57,0);this.parade.push(p)}for(let i=0;i<6;i++){const t=new THREE.Group();this.field.add(t);t.position.set((i%3-1)*3.6,.05,Math.floor(i/3)*2.9+.2);box(t,3.3,.25,2.65,0x8aa6b9,0,-.06,0);this.tiles.push(t)}for(const id of this.logic.ids)this.character(id).root.scale.setScalar(.72);this.camPos.set(0,16,24);this.camLook.set(0,.5,0)}
protected renderGame(_dt:number,now:number){const t=this.logic.phase(now),f=this.logic.films[this.logic.round],n=Math.min(f.length-1,Math.floor(t/5*f.length)),kind=f[n];this.parade.forEach((p,k)=>{p.visible=t<5&&k===kind;p.position.set((t/5*f.length%1-.5)*5,.35,-3.6)});const q=this.logic.question,answer=q>=0?this.logic.answers[this.logic.round][q]:0;this.tiles.forEach((m,i)=>m.rotation.x=this.logic.settled&&i+1!==answer?Math.min(1.3,Math.max(0,(t-14)*5)):0);for(const [i,id] of this.logic.ids.entries()){const p=this.logic.players[id],solo=id===this.logic.solo,at=this.logic.settled?(this.logic.choices[id]??1)-1:p.cursor;this.actor(id,solo?0:t>=9?(at%3-1)*3.6+(i%3-1)*.5:(i-(this.logic.ids.length-1)/2)*1.45,p.out?-Math.min(3,(now-p.hit)*3):.15,solo?-5:t>=9?Math.floor(at/3)*2.9+.2:5.1,now)}this.snapshot(now,{solo:this.logic.solo,round:this.logic.round,phase:t,shown:t<5?kind:-1,question:q,settled:this.logic.settled})}
protected status(id:string){const t=this.logic.phase();return t<5?'記住物件數量':this.logic.players[id].out?'已淘汰':t<9?id===this.logic.solo?'選問題':'等待出題':t<14?'問題：'+this.names[Math.max(0,this.logic.question)]+'有幾個？':'揭曉'}
protected visual(id:string){const t=this.logic.phase(),solo=id===this.logic.solo;if(t<5){const f=this.logic.films[this.logic.round];return {kind:'text' as const,title:'觀察',text:this.names[f[Math.min(f.length-1,Math.floor(t/5*f.length))]]}}return {kind:'grid' as const,title:this.status(id),rows:solo?1:2,cols:3,cells:(solo?this.names:Array.from({length:6},(_,i)=>String(i+1))).map((text,i)=>({text,selected:this.logic.players[id].cursor===i,muted:solo?t>=9:t<9}))}}
protected extraHud(g:CanvasRenderingContext2D){const t=this.logic.phase();draw.statusLine(g,'第 '+(this.logic.round+1)+'/'+this.logic.rounds+' 輪｜'+(t<5?'觀察物件':t<9?'出題者選問題':'數一數：'+this.names[Math.max(0,this.logic.question)]+(t>=14?' 正解 '+this.logic.answers[this.logic.round][Math.max(0,this.logic.question)]:'？')),27);// 號碼標在對應的地板前緣，排在牆上會被出題者的名牌蓋住
 if(t>=9)this.tiles.forEach((m,i)=>{const v=m.position.clone().add(new THREE.Vector3(0,.1,1)).applyMatrix4(this.field.matrixWorld).project(this.engine.camera);draw.text(g,String(i+1),960+v.x*960,540-v.y*540,44,'#ffffff')})}
 protected details() { return duelLabels(this.logic, '出題者', '答題隊') }
protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"218-trap-quiz",thumbnail:"❓",instructions: ({ rounds }) => ["先記住三種物件的數量。","出題者選一個問題，其他人選答案。",(rounds ? `共 ${rounds} 輪，` : "")+"答錯淘汰，最後至少一人存活就贏。"],controller:{"type":"joystick","actionButton":"確認"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
