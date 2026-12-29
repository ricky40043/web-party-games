import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,ball,box,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {LeafLogic,makeLeaves,HEIGHT,type Side} from './logic'
type Lane={root:THREE.Group;leaves:THREE.Mesh[];trunk:THREE.Mesh;scroll:number}
/** 葉片的上下間距，要大於角色身高，頭才不會穿過上面那片葉子。 */
const SPACE=1.7
class Game extends ExpansionRound{
 private logic!:LeafLogic
 private lanes=new Map<string,Lane>()
 constructor(ctx:GameContext){super(ctx,'藤蔓登高賽','看下一片葉子｜按左或右跳躍')}
 protected setup(){
  this.logic=new LeafLogic(this.ctx.players.map(p=>p.id),makeLeaves(this.ctx.random,100),this.ctx.duration, (this.ctx.options?.jumpMs ?? 380) / 1000)
  const n=this.ctx.players.length,span=3.45
  for(const [i,p] of this.ctx.players.entries()){
   const root=new THREE.Group();root.position.x=(i-(n-1)/2)*span;this.field.add(root)
   box(root,span-.12,.32,3.8,p.hex,0,-.23,0)
   const trunk=cylinder(root,.19,13.2,0x198754,0,5.4,0)
   for(let j=0;j<8;j++){const side=j%2?1:-1;const tendril=box(root,.11,.65,.13,0x4a9363,side*.29,j*1.55+.8,-.16);tendril.rotation.z=side*.55}
   const leaves:THREE.Mesh[]=[]
   for(let k=0;k<9;k++){const leaf=mesh(root,new THREE.SphereGeometry(1,12,8),mat(k%2?0x4ade80:0x22c55e));leaf.scale.set(1.05,.12,.63);leaves.push(leaf)}
   const c=this.character(p.id,root,-.87,1,0);c.root.scale.setScalar(.67);c.setFacing(0)
   for(let k=0;k<3;k++){const b=ball(root,.4,0xfacc15,-1.1+k*1.1,.12,1.45);b.scale.y=.3}
   this.lanes.set(p.id,{root,leaves,trunk,scroll:0})
  }
  const dist=Math.max(17,n*2.95+5)
  this.camPos.set(0,8.6,dist);this.camLook.set(0,4.3,0)
 }
 private sync(id:string){const p=this.logic.climbers[id];this.prompt(id,'看下一片葉子！',p.level*HEIGHT+' m',false)}
 protected begin(){this.ctx.players.forEach(p=>this.sync(p.id))}
 protected play(i:PlayerInput){if(i.inputType!=='press')return;const side=i.inputData?.id==='left'?-1:i.inputData?.id==='right'?1:0;if(side&&this.logic.jump(i.playerId,side as Side,this.now)){this.ctx.audio.whoosh();this.chars.get(i.playerId)?.setAnimation('jump')}}
 protected simulate(_dt:number,now:number){for(const e of this.logic.step(now)){if(e.miss)this.ctx.audio.fail();else{this.ctx.audio.tick();const c=this.chars.get(e.id);if(c){const p=c.root.getWorldPosition(new THREE.Vector3());this.spark(e.id,p.x,p.y+.15,p.z,0x86efac,5)}}this.sync(e.id)}}
 protected renderGame(dt:number,now:number){
  for(const [id,l] of this.lanes){
   const p=this.logic.climbers[id],pose=this.logic.pose(id,Math.min(now,this.ctx.duration)),target=Math.max(0,pose.level-2)
   l.scroll=THREE.MathUtils.lerp(l.scroll,target,Math.min(1,dt*12))
   const base=Math.max(0,Math.floor(l.scroll)-1)
   l.trunk.position.y=5.1
   l.leaves.forEach((leaf,k)=>{const level=base+k,side=this.logic.leaves[level];leaf.visible=side!==undefined;leaf.position.set((side??1)*.76,(level-l.scroll)*SPACE+.17,-.8*THREE.MathUtils.clamp(level-pose.level,0,1));leaf.rotation.z=(side??1)*.14;(leaf.material as THREE.MeshStandardMaterial).color.setHex(level===p.level+1?0xfbbf24:level%2?0x4ade80:0x22c55e)})
   const c=this.chars.get(id)!;c.root.position.set(pose.x*.76,(pose.level-l.scroll)*SPACE+.27+pose.air,pose.out*.85+.2)
   c.setFacing(p.move?Math.atan2(p.move.toSide-p.move.fromSide,1.4):0)
   c.setAnimation(p.move?(p.move.miss?'hit':'jump'):'idle')
  }
  this.engine.canvas.dataset.previewLeaf=JSON.stringify(this.ctx.players.map(p=>{const c=this.logic.climbers[p.id];return {level:c.level,next:this.logic.leaves[c.level+1],busy:!!c.move}}))
 }
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(Object.entries(this.logic.scores()).map(([id,s])=>[id,s+' m']))}
 protected reconnect(id:string){this.sync(id)}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'黃色葉片是下一個落腳點',30)}
}
export default defineGame({gameId:'131-leaf-climb',thumbnail:'🌿',instructions:['每人一棵藤蔓，黃色葉片是下一層。','看葉片在左或右，按手機對應按鍵跳過去；跳錯會掉到下方葉片。','30秒內爬到最高者勝，跳躍尚未落地不計入高度。'],controller:{type:'multi-button',buttons:[{id:'left',label:'← 左跳',color:'#16803d'},{id:'right',label:'右跳 →',color:'#b45309'}]},scoring:{unit:'m'},create:ctx=>new Game(ctx)})
