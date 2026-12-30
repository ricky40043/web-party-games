import { survivalLabel } from '../result-labels'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"彈球旋擊浮島","搖桿移動騎乘彈球。")}
private tiles:THREE.Group[]=[];private mounts=new Map<string,{root:THREE.Group;ball:THREE.Mesh;ring:THREE.Mesh}>()
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.spinRadius ?? 160) / 100);for(let i=0;i<9;i++){const g=new THREE.Group();this.field.add(g);g.position.set((i%3-1)*3,0,(Math.floor(i/3)-1)*3);box(g,2.94,.48,2.94,0x8094aa,0,-.24,0);box(g,2.72,.08,2.72,i%2?0xb6c7d8:0xa7b7cd,0,.04,0);for(const x of [-1.25,1.25])for(const z of [-1.25,1.25])ball(g,.09,0xe8ce88,x,.12,z);this.tiles.push(g)}for(const id of this.logic.ids){const root=new THREE.Group();this.field.add(root);const m=ball(root,.48,this.ctx.player(id)?.hex??'#e5b575',0,.51,0);const ring=mesh(root,new THREE.TorusGeometry(.9,.06,6,32),mat(0xf2d18a),0,.65,0);ring.rotation.x=Math.PI/2;this.character(id,root,0,.94,0).root.scale.setScalar(.65);this.mounts.set(id,{root,ball:m,ring})}this.camPos.set(0,18,23);this.camLook.set(0,.5,0)}
private collapsedFx=new Set<number>()
 protected renderGame(_dt:number,now:number){this.tiles.forEach((g,i)=>{const j=this.logic.order.indexOf(i),t=j<0?99:8+j*3;if(this.started&&this.logic.gone.includes(i)&&!this.collapsedFx.has(i)){this.collapsedFx.add(i);const v=g.getWorldPosition(new THREE.Vector3());this.particles.spawnDust(v.x,v.y,v.z,8)}g.position.y=this.logic.gone.includes(i)?-Math.min(5,(now-t)*4):0;g.visible=g.position.y>-4.8;if(t-now<1&&t>now)g.position.y=.04*Math.sin(now*35)});for(const id of this.logic.ids){const p=this.logic.players[id],r=this.mounts.get(id)!,h=this.logic.height(id,now);r.root.position.set(p.x,p.out?-Math.min(5,(now-p.hit)*4):h,p.z);r.root.visible=!p.out||now-p.hit<.65;this.faceMove(this.chars.get(id)!,p.dx,p.dz);r.ball.rotation.set(now*p.dz*4,0,-now*p.dx*4);r.ring.visible=now-this.logic.spin[id]<.3;r.ring.scale.setScalar(1+Math.min(.5,Math.max(0,(now-this.logic.spin[id])*1.5)));this.chars.get(id)!.setAnimation(r.ring.visible?'attack':'jump')}this.snapshot(now,{gone:this.logic.gone,jump:this.logic.jump,spin:this.logic.spin})}
 protected details() {
  return Object.fromEntries(Object.entries(this.logic.players).map(([id, p]) => [id, survivalLabel(p.out ? p.score : null)]))
 }
protected status(id:string){return this.logic.players[id].out?'已淘汰':'按大跳，空中再按旋擊｜避開崩落浮島'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'九格浮島逐步崩落｜空中旋擊推走對手')}

}
export default defineGame({gameId:"267-bounce-spin-isles",thumbnail:"🟣",instructions:["搖桿移動騎乘彈球。","按大跳，空中再按一次旋擊推人。","平台逐步崩落，踩空淘汰。"],controller:{"type":"joystick","actionButton":"大跳／旋擊"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
