import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"鏡頭對焦競速","上下搖桿調整鏡頭距離。")}
private rigs=new Map<string,{lens:THREE.Group;models:THREE.Mesh[];ghosts:THREE.Mesh[];bar:THREE.Mesh}>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.lockMs ?? 400) / 1000);for(const {p,group} of this.stationGrid(5.3,6)){box(group,4.5,.25,4.3,0xa7b5bf,0,.12,-.4);for(const x of [-1.5,1.5])box(group,.12,.1,3.6,0x64748b,x,.27,-.4);const lens=new THREE.Group();group.add(lens);mesh(lens,new THREE.CircleGeometry(.84,32),new THREE.MeshBasicMaterial({color:0x9bd5ef,transparent:true,opacity:.24,side:THREE.DoubleSide,depthWrite:false}),0,1.2,0);mesh(lens,new THREE.TorusGeometry(.85,.08,8,32),mat(0x526982),0,1.2,0);box(lens,.2,.7,.25,0x677f95,0,.34,0);const models=[box(group,.8,.95,.8,0xe98276,0,.83,-1.65),ball(group,.54,0x63b6c9,0,.83,-1.65),mesh(group,new THREE.ConeGeometry(.55,1.25,5),mat(0xe3ba62),0,.92,-1.65)];const ghosts=Array.from({length:2},()=>{const m=ball(group,.48,0xc4e4f2,0,.83,-1.65);(m.material as THREE.MeshStandardMaterial).transparent=true;(m.material as THREE.MeshStandardMaterial).opacity=.22;return m});const bar=box(group,1,.12,.12,0x73c69f,0,.35,1.5);this.character(p.id,group,0,.1,2.2).root.scale.setScalar(.62);this.rigs.set(p.id,{lens,models,ghosts,bar})}this.cameraForStations()}
protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const r=this.rigs.get(id)!,p=this.logic.players[id],c=this.logic.clarity(id),done=p.answered===this.logic.round;r.lens.position.z=-.5+this.logic.focus[id]*2;r.models.forEach((m,i)=>{m.visible=i===this.logic.round;m.rotation.y=now*.45});r.ghosts.forEach((m,i)=>{m.visible=!done&&c<.94;m.position.x=(i===0?-1:1)*(1-c)*.9});r.bar.scale.x=Math.max(.02,c*2.5);this.chars.get(id)!.setAnimation(done?'attack':'idle')}this.snapshot(now,{round:this.logic.round,focus:this.logic.focus,clarity:Object.fromEntries(this.logic.ids.map(id=>[id,this.logic.clarity(id)]))})}
protected status(id:string){return this.logic.players[id].answered===this.logic.round?'對焦成功':'清晰度 '+Math.round(this.logic.clarity(id)*100)+'%'}
protected visual(id:string){return {kind:'text' as const,title:'上下調焦',text:this.status(id),color:this.logic.clarity(id)>.93?'#71d2aa':'#f5cc77'}}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'第 '+(this.logic.round+1)+'/3 輪｜清晰後放開搖桿')}

}
export default defineGame({gameId:"216-lens-focus",thumbnail:"🔍",instructions:({lockMs})=>["上下搖桿調整鏡頭距離。","畫面清晰時放開搖桿，"+(lockMs?"維持 "+lockMs/1000+" 秒。":"保持清晰。"),"三輪依對焦速度計分。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
