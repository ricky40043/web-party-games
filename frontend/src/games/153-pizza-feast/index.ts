import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder} from '@/sdk/expansion-round'
import {makeTeams} from '@/sdk/teams'
import {PizzaLogic} from './logic'
type Rig={root:THREE.Group;tiles:THREE.Group[]}
class Game extends ExpansionRound{
 private logic!:PizzaLogic;private rigs=new Map<string,Rig>();private flashes=new Map<string,number>()
 constructor(ctx:GameContext){super(ctx,'巨型披薩吃吃樂','移動到披薩格｜連打吃掉！')}
 protected setup(){const teams=makeTeams(this.ctx.players.map(p=>p.id),2,this.ctx.random);this.logic=new PizzaLogic(teams,this.ctx.duration, (this.ctx.options?.biteMs ?? 120) / 1000);for(const [i,t] of teams.entries()){const root=new THREE.Group();root.position.x=i===0?-6:6;this.field.add(root);box(root,11,.4,11,0xb98663,0,-.23,0);box(root,10.3,.14,10.3,t.color,0,-.02,0);const tiles=this.logic.boards[t.id].map((hp,j)=>{const g=new THREE.Group();root.add(g);g.position.set((j%5-2)*1.85,0,(Math.floor(j/5)-2)*1.85);box(g,1.77,.25,1.77,0xd8a15c,0,.17,0);box(g,1.62,.10,1.62,hp===3?0xc7803b:0xf6c659,0,.34,0);if(hp===2){for(const x of [-.4,.35])cylinder(g,.25,.07,0xc74339,x,.42,.14);ball(g,.12,0x4a9c48,0,.45,-.46)}if(hp===3)box(g,1.73,.16,.40,0xc17b3d,0,.44,-.63);return g});this.rigs.set(t.id,{root,tiles});for(const id of t.members){const c=this.character(id,root);c.root.scale.setScalar(.72)}}this.camPos.set(0,25,25);this.camLook.set(0,0,0)}
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.move(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y),this.now);if(i.inputType==='press'&&this.logic.bite(i.playerId,this.now)){this.flashes.set(i.playerId,this.now);this.ctx.audio.tick();const c=this.chars.get(i.playerId);if(c){const v=c.root.getWorldPosition(new THREE.Vector3());this.spark(i.playerId,v.x,v.y+.5,v.z,0xffcb70,5)}const team=this.logic.teamOf[i.playerId];this.prompt(i.playerId,'繼續吃披薩',this.logic.teamScore(team)+' / 25 格')}}
 protected simulate(_dt:number,_now:number){}
 protected renderGame(dt:number,now:number){for(const [team,r] of this.rigs){const board=this.logic.boards[team];r.tiles.forEach((g,i)=>{g.visible=board[i]>0;g.scale.y=.42+board[i]*.19;g.scale.x=.78+board[i]*.073;g.scale.z=g.scale.x})}for(const [id,c] of this.chars){const p=this.logic.players[id];const to=new THREE.Vector3((p.cell%5-2)*1.85,.45,(Math.floor(p.cell/5)-2)*1.85);this.faceMove(c,to.x-c.root.position.x,to.z-c.root.position.z,0);c.root.position.lerp(to,Math.min(1,dt*14));c.setAnimation(now-(this.flashes.get(id)??-Infinity)<.2?'attack':'idle')}
 this.engine.canvas.dataset.previewPizza=JSON.stringify({players:this.ctx.players.map(p=>({...this.logic.players[p.id],team:this.logic.teamOf[p.id]})),boards:this.logic.boards})}
 protected scores(){return this.logic.scores()}
 protected teams(){return this.logic.teamOf}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>[p.id,this.logic.teamScore(this.logic.teamOf[p.id])+' 格']))}
 protected extraHud(g:CanvasRenderingContext2D){const t=this.logic.teams;draw.statusLine(g,t.map(v=>v.name+' '+this.logic.teamScore(v.id)+' / 25').join(' ｜ '),30)}
}
export default defineGame({gameId:'153-pizza-feast',thumbnail:'🍕',instructions:({biteMs})=>['紅藍隊各有一份同樣大的披薩，搖桿選格，連打吃掉。','餅皮需三口、配料需兩口、普通一口，吃完一格才計分。','每隊共用'+(biteMs?' '+biteMs/1000+' 秒':'')+'咬食間隔，30秒吃掉最多格的隊伍勝。'],controller:{type:'joystick',actionButton:'吃！'},scoring:{unit:'團隊分'},create:ctx=>new Game(ctx)})
