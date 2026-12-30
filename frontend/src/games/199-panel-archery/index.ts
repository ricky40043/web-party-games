import { duelLabels } from '../result-labels'
import {pinOn} from '@/animations/core/limb-pin'
import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box,ball,mesh,mat} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
import {READY_RELEASE} from '@/animations/loadout'
import {HeldWeapon,WeaponFx,isNinja,loadWeapon} from '@/sdk/three/weapons'
/** Depth the rifle is aimed at: just behind the targets. */
const AIM_Z=4.8,FORWARD=new THREE.Vector3(0,0,1)
class Game extends BatchStage<Logic>{
 protected logic!:Logic
 constructor(ctx:GameContext){super(ctx,"移動靶牌攻防","弓手搭箭再射｜靶牌左右躲避")}
 protected keepsFraming=true
 private shields=new Map<string,THREE.Group>();private dummies:THREE.Group[]=[];private arrows:THREE.Mesh[]=[];private bow=new THREE.Group();private loaded!:THREE.Mesh;private held:HeldWeapon|null=null;private fx:WeaponFx|null=null;private shots:THREE.Group[]=[];private ninja=false;private leave=new Map<number,THREE.Vector3>();private lastFired=-9
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.archerMoveSpeed ?? 550) / 100);this.arena(14,13,0xd7be95);box(this.field,12,.15,1.55,0xa17a51,0,.04,-4.2);box(this.field,12,2.1,.34,0xb78f64,0,1.05,5.3);for(let i=0;i<13;i++)box(this.field,.14,2.2,.38,0x916a4b,i-6,1.1,5.3);for(const z of [2.8,4.3])box(this.field,11.5,.04,.16,0xf7edd4,0,.06,z);
 this.characters(.8);for(const id of this.logic.crew){const c=this.chars.get(id)!;const group=new THREE.Group();c.root.add(group);box(group,1.5,1.4,.14,this.ctx.player(id)?.hex??'#c9c1ae',0,.88,-.42);const edge=mesh(group,new THREE.TorusGeometry(.45,.07,8,24),mat(0xf9e6a5),0,.88,-.51);edge.rotation.y=Math.PI;this.shields.set(id,group)}for(let j=0;j<this.logic.decoys.length;j++){const g=new THREE.Group();this.field.add(g);box(g,.95,1.8,.19,0x948878,0,.9,0);const m=ball(g,.28,0xc9b9a3,0,1.13,-.13);m.scale.set(1,1.1,.28);this.dummies.push(g)}this.chars.get(this.logic.solo)!.root.add(this.bow);this.bow.position.set(.42,.85,.23);mesh(this.bow,new THREE.TorusGeometry(.48,.055,8,32,Math.PI),mat(0xb8844c)).rotation.z=-Math.PI/2;box(this.bow,.026,.87,.026,0xe9e2ca,-.06,0,0);this.loaded=box(this.bow,.035,.035,.95,0xe8c979,0,0,.3);for(let i=0;i<20;i++)this.arrows.push(box(this.field,.05,.05,.85,0xf1c96b));
 // The archer fires a rifle (or throws kunai when playing a ninja). Logic, flight time and hits are unchanged.
 const archer=this.chars.get(this.logic.solo)!;this.ninja=isNinja(archer.player.character);this.bow.visible=false;this.held=new HeldWeapon(this.engine.scene,archer);this.fx=new WeaponFx(this.engine.scene);this.engine.canvas.dataset.weapon=this.held.kind;
 for(let i=0;i<20;i++){const g=new THREE.Group();g.visible=false;this.field.add(g);this.shots.push(g);if(this.ninja)void loadWeapon('kunai').then(k=>{if(k){k.scale.setScalar(1.4);g.add(k)}});else for(let j=0;j<3;j++){const t=new THREE.Mesh(new THREE.CylinderGeometry(.03,.03,.6,5).rotateX(Math.PI/2),new THREE.MeshBasicMaterial({color:0xffe9a3}));g.add(t)}this.arrows[i].visible=false}this.camPos.set(0,15,22);this.camLook.set(0,1,0)}
 protected renderGame(_dt:number,now:number){for(const id of this.logic.ids){const p=this.logic.players[id],c=this.chars.get(id)!;this.actor(id,p.x,0,p.z,now);c.setFacing(id===this.logic.solo?0:Math.PI);const shield=this.shields.get(id);if(shield){shield.rotation.x=p.out?Math.min(Math.PI/2,(now-p.hit)*4):0;const palm=(side:number)=>pinOn(shield,{x:side*.3,y:.95,z:-.33},{fingers:{x:0,y:1,z:-.2},palm:{x:0,y:0,z:-1},fist:0});c.pin(p.out?null:{leftHand:palm(-1),rightHand:palm(1)})}}this.loaded.visible=false
 {const archer=this.chars.get(this.logic.solo)!,firing=now-this.lastFired<.45;{const newest=this.logic.arrows.reduce((m,q)=>Math.max(m,q.start),-9);if(newest>this.lastFired){this.lastFired=newest;if(!this.ninja)this.fx?.flash(o=>this.held!.tip(o),6,.05);if(archer.currentAction==='release')archer.restartAction();this.engine.canvas.dataset.weaponShots=String(Number(this.engine.canvas.dataset.weaponShots??0)+1)}}const p=this.logic.players[this.logic.solo],moving=Math.hypot(p.dx,p.dz)>.12;if(firing)archer.setAnimation(this.ninja?'release':'shoot');else archer.setAnimation(moving?'run':this.logic.loaded?'aim':'idle');archer.setFacing(!firing&&moving&&Math.abs(p.dx)>.05?Math.sign(p.dx)*Math.PI/2:0);this.held?.aim(firing||!moving?this.field.localToWorld(new THREE.Vector3(p.x,1,AIM_Z)):null)};this.dummies.forEach((m,i)=>{const d=this.logic.decoys[i];m.position.set(d.x,.05,d.z);const over=this.logic.crew.some(id=>{const p=this.logic.players[id];return d.z>p.z-.3&&d.z-p.z<1.2&&Math.abs(d.x-p.x)<1.25});m.traverse(o=>{const t=(o as THREE.Mesh).material as THREE.MeshStandardMaterial|undefined;if(t){t.transparent=true;t.opacity+=((over?.28:1)-t.opacity)*.2;t.depthWrite=t.opacity>.95}})});this.arrows.forEach((m,i)=>{const q=this.logic.arrows[i],g=this.shots[i];m.visible=false;g.visible=false;if(q)this.placeShot(g,q,now)});this.snapshot(now,{solo:this.logic.solo,loaded:this.logic.loaded,decoys:this.logic.decoys,arrows:this.logic.arrows})}
 /** A shot is drawn leaving the hand or muzzle and joins the path the rules use further out. */
 private placeShot(g:THREE.Group,q:{x:number;start:number},now:number){const age=now-q.start-(this.ninja?READY_RELEASE:0);if(age<0||!this.held)return
  const z=-4.2+(now-q.start)*10;g.visible=true
  if(this.ninja){const from=this.leaving(q.start,()=>this.chars.get(this.logic.solo)!.grips?.right.position(new THREE.Vector3())),k=Math.min(1,age/.5);g.position.set(THREE.MathUtils.lerp(from.x,q.x,k),THREE.MathUtils.lerp(from.y,.91,k),THREE.MathUtils.lerp(from.z,z,Math.min(1,age/.16)));return}
  // Each round appears at the muzzle as it is then, and flies straight along the barrel to the point being aimed at.
  g.position.set(0,0,0);const muzzle=this.held.tip(new THREE.Vector3());this.field.worldToLocal(muzzle)
  g.children.forEach((t,j)=>{const nose=z-j*.9,key=q.start+j*1000;t.visible=nose>=muzzle.z||this.leave.has(key);if(!t.visible)return
   const from=this.leaving(key,()=>this.held!.tip(new THREE.Vector3())),dir=new THREE.Vector3(q.x,1,AIM_Z).sub(from);dir.multiplyScalar(1/dir.z)
   t.position.copy(from).addScaledVector(dir,Math.max(0,nose-from.z)+.3);t.quaternion.setFromUnitVectors(FORWARD,dir.normalize())})}
 /** Where a shot left from, in field coordinates; read once, the moment it leaves. */
 private leaving(key:number,at:()=>THREE.Vector3|undefined){let from=this.leave.get(key);if(!from){const w=at();from=w?this.field.worldToLocal(w):new THREE.Vector3(0,1,-4.2);this.leave.set(key,from)}return from}
 // A thrown kunai is out of the hand until the next one is drawn.
 protected afterCharacters(dt:number,now:number){const since=now-this.lastFired,out=this.logic.players[this.logic.solo].out;this.held?.update(!out&&(!this.ninja||since<READY_RELEASE||since>=.45));this.fx?.update(dt)}
 destroy(){this.held?.dispose();this.fx?.dispose();super.destroy()}
 protected status(id:string){return id===this.logic.solo?this.logic.loaded?'已搭箭｜按下射出':'按一下搭箭':this.logic.players[id].out?'已淘汰':'靶牌隊｜左右躲避'}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'剩餘靶牌 '+this.logic.crew.filter(id=>!this.logic.players[id].out).length+'/'+this.logic.crew.length)}
 protected details() { return duelLabels(this.logic, '弓手', '靶牌隊') }
 protected teams(){return this.logic.teamOf}
}
export default defineGame({gameId:"199-panel-archery",thumbnail:"🏹",instructions:["單人弓手左右移動，按一次搭箭，再按一次射出。","團隊靶牌左右閃避，其他靶牌及假牌會阻擋移動或箭矢。","全部真人靶牌被擊中時弓手勝；時間到還有靶牌存活則團隊勝。"],controller:{"type":"joystick","actionButton":"搭箭／射擊"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
