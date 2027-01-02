import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"雙筆圈圈救援","用會消失的筆跡共同包圍移動印章")}
 private stamps:THREE.Group[]=[];private rings:THREE.Mesh[][]=[[],[]];private traces=new Map<string,THREE.Line>();private dots=new Map<string,THREE.BufferAttribute>()
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.goal);for(let side=0;side<2;side++){const root=new THREE.Group();root.position.x=side===0?-4.8:4.8;this.field.add(root);box(root,8.25,.45,8.25,0x967454,0,-.27,0);box(root,7.9,.07,7.9,0xf4e5c7,0,.02,0);for(let i=0;i<8;i++)box(root,7.85,.012,.025,0xe6cda9,0,.07,i-3.5);const s=new THREE.Group();root.add(s);cylinder(s,.54,.16,side===0?0xde9076:0x82b8d6,0,.12,0);box(s,.57,.09,.57,0xf8d56b,0,.24,0).rotation.y=Math.PI/4;ball(s,.22,0xe8aa5e,0,.39,0);this.stamps.push(s);for(let j=0;j<16;j++){const a=(j+.5)*Math.PI/8-Math.PI;const m=box(root,.28,.035,.45,0x75ba9d);m.rotation.y=-a;this.rings[side].push(m)}
 for(const id of this.logic.members[side]){const c=this.character(id,root,0,.08,0);c.root.scale.setScalar(.73);const color=this.ctx.player(id)?.hex??'#e8b05b';const crayon=cylinder(c.root,.085,1,color,.35,.4,.35);crayon.rotation.x=-.35;c.hold(crayon,{aimed:true,grip:new THREE.Vector3(0,.35,0)});const geo=new THREE.BufferGeometry();const attr=new THREE.BufferAttribute(new Float32Array(90*3),3);attr.setUsage(THREE.DynamicDrawUsage);geo.setAttribute('position',attr);geo.setDrawRange(0,0);const line=new THREE.Line(geo,new THREE.LineBasicMaterial({color}));line.frustumCulled=false;root.add(line);this.traces.set(id,line);this.dots.set(id,attr)}}this.camPos.set(0,22,25);this.camLook.set(0,.2,0)}
 private rescueFx=[0,0]
 protected renderGame(_dt:number,now:number){for(let side=0;side<2;side++){const s=this.logic.teams[side],stamp=this.stamps[side];if(this.started&&s.score>this.rescueFx[side]){const v=stamp.getWorldPosition(new THREE.Vector3());this.particles.spawnConfetti(v.x,v.y+.6,v.z,16)}this.rescueFx[side]=s.score;stamp.position.set(s.target.x,.08,s.target.z);stamp.rotation.y=now*.6;stamp.scale.setScalar(now-s.lastRescue<.35?1.5:1);for(let i=0;i<16;i++){const a=(i+.5)*Math.PI/8-Math.PI,m=this.rings[side][i];m.position.set(s.target.x+Math.cos(a)*1.55,.075,s.target.z+Math.sin(a)*1.55);m.visible=!!s.marks[i];const id=s.marks[i]?.id;if(id)(m.material as THREE.MeshStandardMaterial).color.set(this.ctx.player(id)?.hex??'#75ba9d')}for(const id of this.logic.members[side]){const p=this.logic.players[id];this.actor(id,p.x,.09,p.z,now);const trail=this.logic.trail[id],line=this.traces.get(id)!,attr=this.dots.get(id)!;trail.forEach((q,i)=>attr.setXYZ(i,q.x,.1,q.z));attr.needsUpdate=true;line.geometry.setDrawRange(0,trail.length)}}this.snapshot(now,{teamOf:this.logic.teamOf,teams:this.logic.teams})}
 protected status(id:string){const s=this.logic.teams[this.logic.teamOf[id]];return '已包圍 '+s.marks.filter(Boolean).length+'/16｜救出 '+s.score+'/'+this.logic.goal+''}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'紅隊 '+this.logic.teams[0].score+'/'+this.logic.goal+'　｜　藍隊 '+this.logic.teams[1].score+'/'+this.logic.goal+'')}
 protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"213-crayon-rescue",thumbnail:"🖍️",instructions:({goal})=>["移動角色會在桌面畫出保留2.8秒的筆跡。","在移動印章周圍畫圈，同隊至少兩人共同填滿一圈的16個角度區；單人隊獨立完成。","先救出"+(goal?" "+goal+" 枚":"指定數量的")+"印章，或時間到救出數最多的隊伍勝。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
