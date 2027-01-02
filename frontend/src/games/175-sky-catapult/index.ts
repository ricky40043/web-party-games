import { redBlueLabels } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,mesh,mat,cylinder} from '@/sdk/expansion-round'
import {Logic} from './logic'
class Game extends ExpansionRound{
 private logic!:Logic;private rigs=new Map<'red'|'blue',{root:THREE.Group;board:THREE.Group;coins:THREE.Mesh[];clouds:THREE.Mesh[]}>();private lastActive=new Map<string,string>()
 constructor(ctx:GameContext){super(ctx,'雲端蹺蹺板淘金','輪流彈射｜飛行者左右移動｜收集空中金幣')}
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.launches);for(const [i,t] of (['red','blue'] as const).entries()){const root=new THREE.Group();this.field.add(root);root.position.x=i===0?-4.6:4.6;const color=i===0?0xf1788e:0x61adf6;box(root,7.7,.25,3.5,color,0,-.13,0);for(let j=0;j<8;j++){const c=ball(root,.76,0xeaf7ff,(j%4-1.5)*2.25,-.28,j<4?-1.65:1.65);c.scale.set(1,.55,.8)}const fulcrum=mesh(root,new THREE.CylinderGeometry(.5,.7,.8,3),mat(0x946f50),0,.4,0);fulcrum.rotation.z=Math.PI/2;const board=new THREE.Group();root.add(board);board.position.y=.81;box(board,4.6,.19,.68,0xc48956);for(const x of [-2,2])box(board,.58,.1,.62,color,x,.12,0);const coins=this.logic.teams[t].coins.map(c=>{const m=cylinder(root,.24,.095,0xfbbf24,c.x,c.y+.72,-.05);m.rotation.x=Math.PI/2;return m});const clouds=Array.from({length:7},(_,j)=>{const c=ball(root,.48,0xffffff,(j%2===0?-1:1)*3.65,1.3+j*.92,-.6);c.scale.set(1.5,.52,.62);return c});for(const id of this.logic.teams[t].members)this.character(id,root,0,.4,1.15).root.scale.setScalar(.68);this.rigs.set(t,{root,board,coins,clouds})}this.camPos.set(0,12,23);this.camLook.set(0,3,0)}
 private syncRoles(){for(const t of ['red','blue'] as const){const active=this.logic.active(t)??'';if(this.lastActive.get(t)===active)continue;this.lastActive.set(t,active);for(const id of this.logic.teams[t].members)this.reconnect(id)}}
 protected begin(){this.syncRoles()}
 protected reconnect(id:string){const t=this.logic.teamOf[id];this.prompt(id,this.logic.active(t)===id?'現在輪到你飛行！左右收集金幣':this.logic.active(t)?'隊友飛行中，等待下一次':'隊伍彈射完成')}
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.axis(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y))}
 protected simulate(dt:number,now:number){const before={red:this.logic.teams.red.coins.map(c=>c.gone),blue:this.logic.teams.blue.coins.map(c=>c.gone)};this.logic.step(dt,now);for(const t of ['red','blue'] as const){const rig=this.rigs.get(t);if(rig)this.logic.teams[t].coins.forEach((c,i)=>{if(c.gone&&!before[t][i]){const v=rig.coins[i].getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y,v.z,0xffdf73,6)}})}this.syncRoles()}
 protected disconnect(id:string){this.logic.axis(id,0,0)}
 protected renderGame(_dt:number,now:number){for(const [t,r] of this.rigs){const p=this.logic.teams[t],active=this.logic.active(t);r.board.rotation.z=active?.2*Math.sin(p.y):0;r.coins.forEach((m,i)=>{m.visible=!p.coins[i].gone;m.rotation.y=now*4+i*.1});r.clouds.forEach((m,i)=>m.position.z=-.6+.07*Math.sin(now+i));for(const [j,id] of p.members.entries()){const c=this.chars.get(id)!;if(id===active){c.root.position.set(p.x,p.y+.75,0);c.setAnimation('jump')}else{c.root.position.set((j-(p.members.length-1)/2)*1.1,.08,1.2);c.setAnimation('idle')}}}this.engine.canvas.dataset.previewCatapult=JSON.stringify({players:this.logic.ids.map(id=>({id,team:this.logic.teamOf[id]})),teams:this.logic.teams,active:{red:this.logic.active('red'),blue:this.logic.active('blue')}})}
 protected details() {
  return redBlueLabels(this.logic.teamOf, team => ' ' + this.logic.teams[team].score + ' 幣')
 }
 protected scores(){return this.logic.scores()}protected teams(){return this.logic.teamOf}protected isOver(){return this.logic.over()||super.isOver()}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'紅 '+this.logic.teams.red.score+' 幣（'+this.logic.teams.red.launches+'/'+this.logic.launches+'） ｜ 藍 '+this.logic.teams.blue.score+' 幣（'+this.logic.teams.blue.launches+'/'+this.logic.launches+'）')}
}
export default defineGame({gameId:"175-sky-catapult",thumbnail:"☁️",instructions:({launches})=>["隊伍蹺蹺板自動輪流彈射，手機提示目前的飛行者。","飛行者左右搖桿移動，盡量收集空中金幣；等待者的搖桿不影響飛行。","落地後換下一人，"+(launches?"每隊共 "+launches+" 次機會，":"")+"累計收集金幣多者獲勝。"],controller:{"type":"joystick"},scoring:{unit:"團隊金幣"},create:ctx=>new Game(ctx)})
