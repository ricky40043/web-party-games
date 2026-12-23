import * as THREE from 'three'
import { defineGame,draw,type GameContext } from '@/sdk'
import { box,ball,cylinder } from '@/sdk/expansion-round'
import { BatchStage } from '@/sdk/batch-176-stage'
import { Logic } from './logic'
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"沙灘探金冒險","移動找金屬探測訊號，訊號越強越靠近埋藏物；接")}
 private holes:THREE.Group[]=[];private lamps:THREE.Mesh[]=[]
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.sitesPerPlayer);this.arena(14,14,0xe8ce92);for(const x of [-6.4,6.4])for(const z of [-6.4,6.4]){cylinder(this.field,.13,1.4,0x9a7549,x,.7,z);for(let i=0;i<5;i++){const leaf=ball(this.field,.4,0x63b88b,x+Math.cos(i*1.25)*.42,1.5,z+Math.sin(i*1.25)*.42);leaf.scale.set(1.6,.28,.65);leaf.rotation.y=i*1.25}}for(const s of this.logic.sites){const g=new THREE.Group();this.field.add(g);g.position.set(s.x,.06,s.z);cylinder(g,.35,.07,0x996c43);if(s.value<0){const spike=ball(g,.22,0xc96950,0,.25,0);spike.scale.y=1.55}else for(let i=0;i<s.value;i++)cylinder(g,.14,.08,0xffcf47,(i-(s.value-1)/2)*.21,.12,0);g.visible=false;this.holes.push(g)}this.characters(.73);for(const id of this.logic.ids){const c=this.chars.get(id)!,rod=new THREE.Group();c.root.add(rod);box(rod,.06,.95,.06,0x466580,0,-.42,0);const m=ball(rod,.15,0x48d5bd,0,-.88,0);c.hold(rod,{aimed:true});rod.rotation.x=-.45;this.lamps.push(m)}this.camPos.set(0,19,21);this.camLook.set(0,.45,0)}
 protected renderGame(_dt:number,now:number){this.holes.forEach((m,i)=>{const gone=this.logic.sites[i].gone;if(this.started&&gone&&!m.visible){const v=m.getWorldPosition(new THREE.Vector3());this.particles.spawnDust(v.x,v.y+.1,v.z,7)}m.visible=gone});for(const [i,id] of this.logic.ids.entries()){const p=this.logic.players[id],s=this.logic.signal(id);this.actor(id,p.x,0,p.z,now);const m=this.lamps[i];(m.material as THREE.MeshStandardMaterial).color.setRGB(.25+s*.75,.3+s*.65,.35-s*.18);m.scale.setScalar(1+s*.45)}this.snapshot(now,{sites:this.logic.sites})}
 protected status(id:string){const n=Math.round(this.logic.signal(id)*100);return '探測訊號 '+n+'% '+(n>=82?'｜可以挖掘！':'｜繼續尋找')}
 protected visual(id:string){const n=Math.round(this.logic.signal(id)*100);return {kind:'text' as const,title:'金屬探測器',text:'訊號 '+n+'% '+(n>=82?'●●●':'●'),color:n>=82?'#fbbf24':'#38bdf8'}}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'靠近埋藏物時探測器變亮　｜　當心陷阱！',960,126,28,'#fef08a')}
}
export default defineGame({gameId:"185-metal-scout",thumbnail:"🏖️",instructions:["移動找金屬探測訊號，訊號越強越靠近埋藏物；接近後按挖掘","金幣依價值加分、陷阱扣3分（最低0）；挖過位置不能重挖","2～8人共享沙灘，依人數增加埋藏點；手機顯示訊號"],controller:{type:'joystick',actionButton:"挖掘"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
