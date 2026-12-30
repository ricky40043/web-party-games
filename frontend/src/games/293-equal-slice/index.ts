import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"雙人等面積切割","雙人分別控制刀的兩端左右移動。")}
private rigs:{cells:THREE.InstancedMesh;knife:THREE.Mesh;handles:THREE.Mesh[]}[]=[];private shown=-1
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.rounds);for(let s=0;s<2;s++){const g=new THREE.Group();g.position.x=s===0?-4.5:4.5;this.field.add(g);box(g,8,.4,7,0xa98e73,0,-.2,0);box(g,6.7,.13,5.9,0xe2c99e,0,.08,0);const cells=new THREE.InstancedMesh(new THREE.BoxGeometry(.22,.25,.22),mat(0xd99286),600);g.add(cells);const knife=box(g,.09,.22,5,0xd2dce1,0,.6,0);const handles=[box(g,.45,.28,.55,0x697b90,0,.6,-2.5),box(g,.45,.28,.55,0x697b90,0,.6,2.5)];for(const [i,id] of this.logic.members[s].entries())this.character(id,g,(i-(this.logic.members[s].length-1)/2)*1.4,.1,3.6).root.scale.setScalar(.68);this.rigs.push({cells,knife,handles})}this.camPos.set(0,22,25);this.camLook.set(0,.4,0)}
protected renderGame(_dt:number,now:number){const k=Math.min(this.logic.rounds-1,this.logic.round),changed=this.shown!==k;for(let s=0;s<2;s++){const r=this.rigs[s],a=this.logic.ends[s],q=this.logic.shapes[k];if(changed){const m=new THREE.Matrix4();r.cells.count=q.length;q.forEach((v,i)=>{m.makeTranslation(v.x,.29,v.z);r.cells.setMatrixAt(i,m)});r.cells.instanceMatrix.needsUpdate=true;r.cells.computeBoundingSphere()}r.knife.position.set((a[0]+a[1])/2,.65,0);r.knife.rotation.y=Math.atan2(a[1]-a[0],5);r.knife.scale.z=Math.hypot(a[1]-a[0],5)/5;r.handles.forEach((m,i)=>m.position.x=a[i]);for(const id of this.logic.members[s])this.chars.get(id)!.setAnimation(Math.abs(this.logic.players[id].dx)>.2?'run':'idle')}this.shown=k;this.snapshot(now,{ends:this.logic.ends,shape:this.logic.shapes[k],round:this.logic.round,points:this.logic.points,teamOf:this.logic.teamOf,roles:Object.fromEntries(this.logic.ids.map(id=>[id,this.logic.role(id)]))})}
protected status(id:string){return this.logic.round>=this.logic.rounds?'完成':(['上端左右','下端左右','左右控制上端／上下控制下端'][this.logic.role(id)])+'｜第 '+(this.logic.round+1)+'/'+this.logic.rounds+' 輪'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'每10秒自動切割｜比較面積是否接近50:50｜紅 '+this.logic.points[0]+'：'+this.logic.points[1]+' 藍',26)}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"293-equal-slice",thumbnail:"🥩",instructions:["雙人分別控制刀的兩端左右移動。","單人隊用左右及上下控制兩端。","每10秒切割，面積越接近一半越好。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
