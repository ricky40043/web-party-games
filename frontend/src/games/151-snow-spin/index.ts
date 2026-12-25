import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,mesh,mat,cylinder} from '@/sdk/expansion-round'
import {pinOn} from '@/animations/core/limb-pin'
import {SpinLogic,KEYS} from './logic'
class Game extends ExpansionRound{
 private logic!:SpinLogic;private rigs=new Map<string,{board:THREE.Mesh;root:THREE.Group;turn:THREE.Group;label:THREE.Mesh}>();private round=0
 constructor(ctx:GameContext){super(ctx,'滑雪空中旋轉王','空中依 A → B → Y → X 旋轉')}
 protected setup(){this.logic=new SpinLogic(this.ctx.players.map(p=>p.id), this.ctx.options?.jumps);for(const {p,group} of this.stationGrid(5.2,8.6)){box(group,4.9,.18,8.3,0xf1f5f9,0,0,0);const slope=box(group,4.7,.23,3.1,0xb6dcef,0,.7,-2.6);slope.rotation.x=.38;const lip=box(group,4.7,.21,1.1,0xe2f4fc,0,.22,-.8);lip.rotation.x=-.22;for(const x of [-2.1,2.1]){const tree=mesh(group,new THREE.ConeGeometry(.48,1.8,7),mat(0x347d69),x,.9,-3.2);tree.rotation.y=.2;cylinder(group,.06,.72,0x8d694b,x,.36,-3.2)}
 const root=new THREE.Group();group.add(root);const turn=new THREE.Group();root.add(turn);const board=box(turn,.59,.10,1.5,p.hex,0,.1,0);board.rotation.z=.04;const c=this.character(p.id,turn,0,.16,0);c.root.scale.setScalar(.85);c.setFacing(0);const label=box(group,1.5,.1,.16,0x334155,0,.17,3.8);this.rigs.set(p.id,{board,root,turn,label})}this.cameraForStations()}
 protected play(i:PlayerInput){if(i.inputType==='press'&&this.logic.press(i.playerId,i.inputData?.id,this.now)){this.ctx.audio.tick();const c=this.chars.get(i.playerId);if(c){const v=c.root.getWorldPosition(new THREE.Vector3());this.spark(i.playerId,v.x,v.y+.7,v.z,0xd8f5ff,5)}const p=this.logic.players[i.playerId];this.prompt(i.playerId,'下一鍵 '+KEYS[p.next].toUpperCase(),p.angle+'°')}}
 protected simulate(_dt:number,now:number){this.logic.step(now);const n=Math.floor(now/6);if(n!==this.round&&n<this.logic.jumps){this.round=n;this.ctx.sendToPlayers({prompt:'新一跳：依序旋轉',locked:false})}}
 protected renderGame(dt:number,now:number){const t=Math.min(5.99,Math.min(now,this.logic.jumps*6-.01)%6),h=t<1?Math.max(.1,1.25-t):t<5?Math.sin((t-1)/4*Math.PI)*3.1+.12:.12;for(const [id,r] of this.rigs){const p=this.logic.players[id];r.root.position.set(0,h,-3.65+t*1.25);r.turn.rotation.y=THREE.MathUtils.lerp(r.turn.rotation.y,p.angle*Math.PI/180,Math.min(1,dt*20));if(t<1)r.turn.rotation.y=0;r.root.rotation.z=this.logic.air(now)?.12*Math.sin(now*4):0;r.label.scale.x=Math.max(.025,Math.min(1,p.angle/1440));const c=this.chars.get(id)!;c.setAnimation(this.logic.air(now)?'jump':'idle');c.pin({leftFoot:pinOn(r.board,{x:.1,y:.06,z:.3}),rightFoot:pinOn(r.board,{x:-.1,y:.06,z:-.28})})}
 this.engine.canvas.dataset.previewSpin=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),now})}
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(Object.entries(this.scores()).map(([id,s])=>[id,s+'°']))}
 protected isOver(){return this.now>=this.logic.jumps*6||super.isOver()}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'第 '+Math.min(this.logic.jumps,Math.floor(this.now/6)+1)+' 跳｜'+(this.logic.air(this.now)?'旋轉！':'準備／落地'),960,126,29,'#fef08a')}
}
export default defineGame({gameId:'151-snow-spin',thumbnail:'🏂',instructions:['滑下雪道後有4秒空中時間。','依 A、B、Y、X 順序循環按下，每正確鍵轉90度。','所有跳躍取最佳角度，最高者勝。'],controller:{type:'multi-button',columns:2,buttons:[{id:'a',label:'A',color:'#22c55e'},{id:'b',label:'B',color:'#ef4444'},{id:'y',label:'Y',color:'#eab308'},{id:'x',label:'X',color:'#3b82f6'}]},scoring:{unit:'°'},create:ctx=>new Game(ctx)})
