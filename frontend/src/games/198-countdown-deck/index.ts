import { survivalLabel } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"倒數陷落擂台","看數字｜零時陷落｜推開對手")}
 private tiles:THREE.Group[]=[];private digits:{canvas:HTMLCanvasElement;texture:THREE.CanvasTexture;value:number}[]=[]
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.tickIntervalPercent);box(this.field,9.5,.3,9.5,0x35455f,0,-1.8,0);for(let i=0;i<9;i++){const tile=new THREE.Group();this.field.add(tile);tile.position.set((i%3-1)*3,0,(Math.floor(i/3)-1)*3);box(tile,2.92,.54,2.92,0x719eb0,0,-.28,0);const c=document.createElement('canvas');c.width=c.height=128;const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;const label=new THREE.Mesh(new THREE.PlaneGeometry(2.35,2.35),new THREE.MeshBasicMaterial({map:texture,transparent:true}));tile.add(label);label.rotation.x=-Math.PI/2;label.position.y=.024;this.tiles.push(tile);this.digits.push({canvas:c,texture,value:-1});box(this.field,2.9,.08,2.9,0x131c30,tile.position.x,-1.62,tile.position.z)}this.characters(.85);this.camPos.set(0,17,16);this.camLook.set(0,.4,0)}
 protected renderGame(_dt:number,now:number){this.logic.tiles.forEach((q,i)=>{const tile=this.tiles[i],open=q.openUntil>now;if(this.started&&open&&tile.visible){const v=tile.getWorldPosition(new THREE.Vector3());this.particles.spawnDust(v.x,v.y+.1,v.z,8);this.particles.spawnSparks(v.x,v.y+.15,v.z,0xeac37b,5)}tile.visible=!open;const d=this.digits[i];if(d.value!==q.count){d.value=q.count;const c=d.canvas.getContext('2d')!;c.clearRect(0,0,128,128);c.fillStyle=q.count<=2?'#e64b44':q.count<=4?'#e9b54d':'#4b879c';c.fillRect(0,0,128,128);c.fillStyle='#ffffff';c.font='bold 88px sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(String(q.count),64,67);d.texture.needsUpdate=true}});for(const id of this.logic.ids){const p=this.logic.players[id];this.actor(id,p.x,p.out?-Math.min(2,(now-p.hit)*4):.04,p.z,now);if(now-p.last<.15)this.spark(id,p.x,.65,p.z,0xf8cc64,3)}this.snapshot(now,{tiles:this.logic.tiles})}
 protected details() {
  return Object.fromEntries(Object.entries(this.logic.players).map(([id, p]) => [id, survivalLabel(p.out ? p.score : null)]))
 }
 protected status(id:string){const p=this.logic.players[id],i=this.logic.tile(p);return p.out?'已淘汰':i>=0?'所在格 '+this.logic.tiles[i].count+'｜留意旁邊洞口':'離開平台'}
 protected visual(id:string){const at=this.logic.tile(this.logic.players[id]);return {kind:'grid' as const,title:'倒數地板｜自己的位置有框',rows:3,cols:3,cells:this.logic.tiles.map((q,i)=>({text:q.count?String(q.count):'洞',color:q.count===0?'#162238':q.count<=2?'#d95b50':q.count<=4?'#dca74a':'#5793a3',selected:i===at}))}}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'數字歸零：地板崩落！',30)}
 
}
export default defineGame({gameId:"198-countdown-deck",thumbnail:"🔢",instructions:["平台九格各自倒數，歸零後暫時變成洞。","搖桿移動，按推擊可將面前的對手撞向洞口或平台外。","最後存活者勝，30秒內存活並列。"],controller:{"type":"joystick","actionButton":"推擊"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
