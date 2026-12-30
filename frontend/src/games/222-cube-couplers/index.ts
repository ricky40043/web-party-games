import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"雙人立方體拼合","搖桿每次轉動半塊90度。")}
private pairs:{a:THREE.Group;b:THREE.Group}[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.goal);for(let s=0;s<2;s++){const root=new THREE.Group();this.field.add(root);root.position.x=s===0?-4.8:4.8;box(root,8,.35,7,0x617b97,0,-.18,0);const a=new THREE.Group(),b=new THREE.Group();root.add(a,b);for(let x=0;x<2;x++)for(let y=0;y<2;y++)for(let z=0;z<2;z++){const inA=(x===0&&y===0)||(z===0&&y===1);box(inA?a:b,.93,.93,.93,inA?0x7ac6ad:0xe4b56d,x-.5,y-.5,z-.5)}for(const [i,id] of this.logic.members[s].entries())this.character(id,root,(i-(this.logic.members[s].length-1)/2)*1.5,.1,2.6).root.scale.setScalar(.7);this.pairs.push({a,b})}this.camPos.set(0,10,23);this.camLook.set(0,1.4,0)}
private joinedFx=[0,0]
 protected renderGame(_dt:number,now:number){for(let s=0;s<2;s++){const p=this.logic.puzzles[s],r=this.pairs[s],f=Math.max(0,1-(now-p.flash)/.75),gap=1.55*(1-f);r.a.position.set(-gap,1.9,-.7);if(this.started&&p.score>this.joinedFx[s]){const v=r.a.getWorldPosition(new THREE.Vector3());this.particles.spawnConfetti(v.x,v.y+.5,v.z,18)}this.joinedFx[s]=p.score;r.b.position.set(gap,1.9,-.7);r.a.rotation.set(p.a[1]*Math.PI/2,p.a[0]*Math.PI/2,0);r.b.rotation.set((p.b[1]-p.target[1])*Math.PI/2,(p.b[0]-p.target[0])*Math.PI/2,0);for(const id of this.logic.members[s])this.chars.get(id)!.setAnimation(f>.1?'attack':'idle')}this.snapshot(now,{teamOf:this.logic.teamOf,puzzles:this.logic.puzzles,half:this.logic.half})}
protected status(id:string){const s=this.logic.puzzles[this.logic.teamOf[id]];return '控制半塊 '+(this.logic.half[id]+1)+'｜'+(this.logic.aligned(s)?'已對位':'調整俯仰及偏航')+'｜完成 '+s.score+'/'+this.logic.goal+''}
protected visual(id:string){const s=this.logic.puzzles[this.logic.teamOf[id]],h=this.logic.half[id],a=h===0?s.a:s.b,b=h===0?s.b:s.a,sign=h===0?-1:1,mod=(v:number)=>(v%4+4)%4;return {kind:'grid' as const,title:'半塊 '+(h+1)+'｜目前／目標',rows:2,cols:2,cells:[{text:'水平 '+a[0]*90+'°',selected:true},{text:mod(b[0]+sign*s.target[0])*90+'°'},{text:'垂直 '+a[1]*90+'°',selected:true},{text:mod(b[1]+sign*s.target[1])*90+'°'}]}}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'紅隊 '+this.logic.puzzles[0].score+'/'+this.logic.goal+'　｜　藍隊 '+this.logic.puzzles[1].score+'/'+this.logic.goal+'')}
protected details(){return this.logic.details()}
 protected teams(){return this.logic.teamMap()}
}
export default defineGame({gameId:"222-cube-couplers",thumbnail:"🧊",instructions: ({ goal }) => ["搖桿每次轉動半塊90度。","隊友控制兩半；單人隊按鍵切換半塊。","對齊 0.35 秒就合體，"+(goal ? `先完成 ${goal} 對` : "先完成指定對數")+"就贏。"],controller:{"type":"joystick","actionButton":"切換／確認"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
