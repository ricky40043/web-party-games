import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"雙色落塊壓縮戰","左右移動雙色落塊，按鍵旋轉。")}
private grids=new Map<string,{tiles:THREE.Mesh[];active:THREE.Mesh[];press:THREE.Mesh}>();private palette=[0x435770,0xe68c83,0x7dbbd9,0xe8c36e,0x83c59f,0xa69b92]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.goal);for(const {p,group} of this.stationGrid(4.8,6.7)){const root=new THREE.Group();group.add(root);box(root,3.95,.22,6.1,0x60768d,0,.04,0);const tiles:THREE.Mesh[]=[];for(let y=0;y<10;y++)for(let x=0;x<6;x++){box(root,.55,.03,.55,0x8395a6,(x-2.5)*.59,.18,(y-4.5)*.59);const m=box(root,.55,.42,.55,0xffffff,(x-2.5)*.59,.4,(y-4.5)*.59);tiles.push(m)}const active=[box(root,.54,.48,.54,0xffffff),box(root,.54,.48,.54,0xffffff)];const press=box(root,3.7,.26,.38,0x9eacb6,0,1.4,-2.93);this.character(p.id,root,0,.1,3.2).root.scale.setScalar(.62);this.grids.set(p.id,{tiles,active,press})}this.cameraForStations()}
private clearFx=new Map<string,number>()
 protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const r=this.grids.get(id)!,b=this.logic.boards[id],score=this.logic.players[id].score;if(this.started&&score>(this.clearFx.get(id)??0)){const v=r.press.getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y+.6,v.z,0xffd77c,8)}this.clearFx.set(id,score);r.tiles.forEach((m,i)=>{const v=b[i%6][Math.floor(i/6)];m.visible=v>0;(m.material as THREE.MeshStandardMaterial).color.setHex(this.palette[v])});const a=this.logic.cells(this.logic.pairs[id]);r.active.forEach((m,i)=>{const v=a[i];m.visible=!this.logic.players[id].out&&v.y>=0;m.position.set((v.x-2.5)*.59,.65,(v.y-4.5)*.59);(m.material as THREE.MeshStandardMaterial).color.setHex(this.palette[v.c])});const t=now%12;r.press.position.z=t<.5&&now>=12?-2.93+Math.sin(t/.5*Math.PI)*5.4:-2.93;this.chars.get(id)!.setAnimation(now-this.logic.players[id].last<.2?'attack':'idle')}this.snapshot(now,{boards:this.logic.boards,pairs:this.logic.pairs,compress:this.logic.compress})}
protected status(id:string){return this.logic.players[id].out?'盤面已滿':'兩同色相鄰消除｜'+this.logic.players[id].score+'/'+this.logic.goal}
protected visual(id:string){const b=this.logic.boards[id],q=this.logic.cells(this.logic.pairs[id]);return {kind:'grid' as const,title:this.status(id),rows:10,cols:6,cells:Array.from({length:60},(_,i)=>{const x=i%6,y=Math.floor(i/6),a=q.find(v=>v.x===x&&v.y===y),v=a?.c??b[x][y];return {text:v===5?'▧':'',color:'#'+this.palette[v].toString(16).padStart(6,'0'),selected:!!a}})}}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'左右移動｜上推立即落下｜下推加速｜按鍵旋轉')}

}
export default defineGame({gameId:"263-pair-block-crush",thumbnail:"🧱",instructions:({goal})=>["左右移動雙色落塊，按鍵旋轉。","上推立即落下、下推加速；兩塊以上同色相鄰消除。","磚塊與相鄰消除一起破裂，每12秒清底層壓縮；"+(goal?"先得 "+goal+" 分":"先達目標分數")+"或撐到最後即結束，分數最高者勝。"],controller:{"type":"joystick","actionButton":"旋轉"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
