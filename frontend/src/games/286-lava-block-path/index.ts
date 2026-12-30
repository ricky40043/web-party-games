import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic,optionLayout,TILE_TURN} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"熔岩拼橋選塊","移動搖桿選橋塊並確認。")}
private paths=new Map<string,THREE.Mesh[]>();private options:THREE.Group[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.goal);for(const {p,group} of this.stationGrid(4.8,7)){box(group,4.4,.15,6.4,0xd47e57,0,-.02,0);box(group,4.1,.25,.75,0x687f95,0,.2,2.9);box(group,4.1,.25,.7,0x687f95,0,.2,-2.9);const tiles=Array.from({length:24},(_,i)=>box(group,.9,.24,.42,0xa7beca,(i%2-.5)*1.1,.2,2.48-Math.floor(i/2)*.43));this.paths.set(p.id,tiles);this.character(p.id,group,0,.4,2.85).root.scale.setScalar(.65)}const layout=optionLayout(this.ctx.players.length);if(layout[0].y>1){const w=layout[layout.length-1].x-layout[0].x+2.6;box(this.field,w,1.5,2.6,0x475569,0,.75,layout[0].z)}for(const t of layout){const g=new THREE.Group();this.field.add(g);g.position.set(t.x,t.y,t.z);g.scale.setScalar(t.scale);box(g,1.55,.23,1.4,0x8e9aab);for(let j=0;j<3;j++)box(g,.38,.3,.36,0xe3c98c,(j-1)*.42,.24,0);this.options.push(g)}this.cameraForStations();this.camLook.z=-1.5}
protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const a=this.paths.get(id)!,h=this.logic.history[id];a.forEach(m=>m.visible=false);let k=0;for(const q of h)for(let j=0;j<q.length&&k<12;j++,k++){const r=j===q.length-1?q.to:q.from;a[k*2+r].visible=true;if(j===q.length-1&&q.from!==q.to)a[k*2+q.from].visible=true}this.actor(id,(this.logic.edge[id]-.5)*1.1,.42,2.85-Math.min(12,this.logic.progress[id])*.43,now)}this.options.forEach((g,i)=>{const q=this.logic.options[i];g.rotation.y=(q.to-q.from)*TILE_TURN;g.children.slice(1).forEach((m,j)=>{m.visible=j<q.length;(m as THREE.Mesh).position.z=(j%2?q.to:q.from)*.4-.2})});this.snapshot(now,{options:this.logic.options,edge:this.logic.edge,progress:this.logic.progress,round:this.logic.round,locked:Object.keys(this.logic.choices)})}
protected status(id:string){const k=this.logic.players[id].cursor;return '路徑 '+this.logic.progress[id]+'/'+this.logic.goal+'｜'+(id in this.logic.choices?'已鎖定 '+(k+1)+' 號':'要選「'+(this.logic.edge[id]?'右':'左')+'」入口，目前 '+(k+1)+' 號')}
protected visual(id:string){return {kind:'grid' as const,title:this.status(id),rows:this.logic.tiles>4?2:1,cols:this.logic.tiles>4?this.logic.tiles/2:4,cells:this.logic.options.map((q,i)=>({text:(q.from?'右':'左')+'→'+(q.to?'右':'左'),detail:(i+1)+' 號・'+q.length+' 格',selected:this.logic.players[id].cursor===i,muted:q.from!==this.logic.edge[id]}))}}
protected extraHud(g:CanvasRenderingContext2D){this.options.forEach((o,i)=>{const v=o.getWorldPosition(new THREE.Vector3());v.y+=.7;v.project(this.engine.camera);draw.text(g,String(i+1),(v.x+1)*960,(1-v.y)*540,34,'#fff')});draw.statusLine(g,'每10秒結算｜同選衝突｜入口不符沉沒｜先跨 '+this.logic.goal+' 格',26)}

}
export default defineGame({gameId:"286-lava-block-path",thumbnail:"🧩",instructions:({goal})=>["搖桿左右換橋塊，兩排時上下換排，按確認鎖定；5～6 人有 6 塊，7～8 人有 8 塊。","同選或入口不符不能前進。","先跨越"+(goal?" "+goal+" 格":"指定格數的")+"熔岩者勝。"],controller:{"type":"joystick","actionButton":"確認"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
