import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,cylinder} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"窄道煙火接力","持有煙火的人沿彎曲窄道前進。")}
private path:THREE.Mesh[]=[];private cargo=new THREE.Group();private flags:THREE.Mesh[]=[]
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.legs);box(this.field,14,.18,15,0x68acc7,0,-.8,0);for(let i=0;i<=40;i++)this.path.push(box(this.field,1.55,.32,.27,0xd0af7f));for(const z of [-5.4,5.4]){box(this.field,7,.38,1.5,0x9aaca9,0,-.12,z);for(const x of [-3,3])cylinder(this.field,.12,1.35,0xa18059,x,.63,z)}for(let i=0;i<this.logic.legs;i++){const m=ball(this.field,.19,0xf0c86c,(i-(this.logic.legs-1)/2)*.6,.5,-6);this.flags.push(m)}this.field.add(this.cargo);box(this.cargo,.48,.42,.48,0xc39463,0,.24,0);for(const x of [-.15,.15])for(const z of [-.15,.15])cylinder(this.cargo,.08,.62,0xe98d7c,x,.56,z);this.characters(.73);this.camPos.set(0,19,21);this.camLook.set(0,.2,0)}
private relayFx=0
 protected renderGame(_dt:number,now:number){if(this.started&&this.logic.segment>this.relayFx){const v=this.cargo.getWorldPosition(new THREE.Vector3());this.particles.spawnSparks(v.x,v.y+1,v.z,0xffcc77,18);this.particles.spawnConfetti(v.x,v.y+1.5,v.z,this.logic.segment>=this.logic.legs?40:12)}this.relayFx=this.logic.segment;const s=Math.min(this.logic.legs-1,this.logic.segment);for(let i=0;i<this.path.length;i++){const progress=i*.25,m=this.path[i],x=Math.sin(progress*.55+s*.7)*1.4;m.position.set(x,-.13,5-progress);m.rotation.y=-Math.atan(.77*Math.cos(progress*.55+s*.7))}const id=this.logic.carrier(),p=this.logic.players[id];this.cargo.position.set(p.x,.8,5-this.logic.progress);this.cargo.visible=this.logic.segment<this.logic.legs;for(const [i,j] of this.logic.ids.entries()){const c=this.logic.players[j],active=j===id&&this.logic.segment<this.logic.legs;this.chars.get(j)!.setRole(active?'carry':null);this.actor(j,active?c.x:(i%4-1.5)*1.2,active&&now<this.logic.resetUntil?-.25:.05,active?5-this.logic.progress:i<4?6.3:-6.3,now)}this.flags.forEach((m,i)=>(m.material as THREE.MeshStandardMaterial).color.setHex(i<this.logic.segment?0x77d2a4:0xf0c86c));this.snapshot(now,{segment:this.logic.segment,progress:this.logic.progress,carrier:id,center:this.logic.center(),resetUntil:this.logic.resetUntil})}
 protected details() {
  const text = `全隊完成 ${this.logic.segment}/${this.logic.legs} 段`
  return Object.fromEntries(this.logic.ids.map(id => [id, text]))
 }
protected status(id:string){return this.logic.segment>=this.logic.legs?'全隊送達！':id===this.logic.carrier()?'沿窄道前進｜第 '+(this.logic.segment+1)+' 段':'等待交棒'}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'煙火接力 '+Math.min(this.logic.legs,this.logic.segment+1)+'/'+this.logic.legs+'｜'+(this.now<this.logic.resetUntil?'落水重置':'沿路面前進'),27)}

}
export default defineGame({gameId:"243-firework-relay",thumbnail:"🎆",instructions:["持有煙火的人沿彎曲窄道前進。","跌落回段首並暫停，走完自動交棒。","全隊合作送達，人多時中途也會交棒。"],controller:{"type":"joystick"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
