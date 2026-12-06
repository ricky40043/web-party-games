import * as THREE from 'three'
import { three,type GameContext } from '@/sdk'
import { WEAK_POINTS,FIRE_ZONES,RANGE,type DragonLogic } from './logic'
const stone=0x394b50,scale=0x315d62,spine=0xd2aa70
function mesh(g:THREE.BufferGeometry,color:number,x=0,y=0,z=0){
 const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color,roughness:.78,metalness:.1,flatShading:true}));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m
}
function ell(c:number,x:number,y:number,z:number,a:number,b:number,d:number){const m=mesh(new THREE.SphereGeometry(1,18,12),c,x,y,z);m.scale.set(a,b,d);return m}
function joint(a:THREE.Vector3,b:THREE.Vector3,r1:number,r2:number,c:number){const m=mesh(new THREE.CylinderGeometry(r2,r1,a.distanceTo(b),12),c);m.position.copy(a).add(b).multiplyScalar(.5);m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),b.clone().sub(a).normalize());return m}
const v=(x:number,y:number,z:number)=>new THREE.Vector3(x,y,z)
function ring(r:number,c:number,x:number,z:number){const m=mesh(new THREE.RingGeometry(r-.10,r,64),c,x,.055,z);m.rotation.x=-Math.PI/2;const mat=m.material;mat.side=THREE.DoubleSide;mat.emissive.set(c);mat.emissiveIntensity=.45;return m}
export class DragonScene{
 readonly engine:three.PartyThreeEngine
 private dragon=new THREE.Group()
 private head=new THREE.Group()
 private jaw=new THREE.Group()
 private wings:THREE.Group[]=[]
 private tail=new THREE.Group()
 private heroes=new Map<string,three.PartyCharacter>()
 private markers=WEAK_POINTS.map(q=>({q,m:ring(RANGE,0x88aeb4,q.x,q.z)}))
 private danger:THREE.Mesh[]=[]
 private flames:THREE.Mesh[]=[]
 constructor(ctx:GameContext){
  this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0x172b45,skyBottom:0x4e646b})
  this.engine.canvas.dataset.testid='dragon-raid-3d'
  const s=this.engine.scene
  this.engine.camera.position.set(0,22,25);this.engine.camera.lookAt(0,0,0)
  this.engine.camera.fov=43;this.engine.camera.updateProjectionMatrix()
  s.add(mesh(new THREE.CylinderGeometry(16,17,1,12),0x202e35,0,-.65,0))
  s.add(mesh(new THREE.BoxGeometry(21.2,.3,21.2),stone,0,-.18,0))
  for(let x=-10;x<=10;x+=2)for(let z=-10;z<=10;z+=2)s.add(mesh(new THREE.BoxGeometry(1.93,.04,1.93),(x+z)%4?0x46575b:0x3d4f54,x,-.005,z))
  s.add(ring(10.4,0xc5a673,0,0),ring(2.2,0x668c8c,0,0))
  for(let i=0;i<12;i++){
   const a=i*Math.PI/6,x=13*Math.cos(a),z=13*Math.sin(a)
   s.add(mesh(new THREE.CylinderGeometry(.5,.8,3+(i%3),6),stone,x,1.5,z),mesh(new THREE.CylinderGeometry(.85,.85,.23,6),spine,x,3+(i%3)*.5,z))
   const gem=mesh(new THREE.OctahedronGeometry(.43),0xff8f36,x,3.6+(i%3)*.5,z);gem.material.emissive.set(0xff6420);gem.material.emissiveIntensity=.75;s.add(gem)
  }
  const rim=new THREE.DirectionalLight(0xfab76f,1.5);rim.position.set(-10,9,-12);s.add(rim)
  this.dragon.add(ell(scale,0,1.65,-.4,1.45,1.4,2.4),ell(0x92714d,0,1.35,1,1.13,.8,1.6))
  for(const d of [-1,1]){
   for(const z of [-1.6,1]){
    this.dragon.add(joint(v(d*.8,1.6,z),v(d*1.8,.65,z+.3),.53,.36,scale),joint(v(d*1.8,.65,z+.3),v(d*1.8,.24,z+.9),.35,.23,scale),ell(scale,d*1.8,.21,z+.95,.52,.25,.7))
    for(let k=-1;k<=1;k++)this.dragon.add(ell(spine,d*1.8+k*.26,.16,z+1.48,.10,.12,.30))
   }
   const w=new THREE.Group();w.position.set(d*.95,2.25,-.8)
   const points=[v(0,0,0),v(d*2.1,1.85,-.25),v(d*4.2,1.35,.8),v(d*3.6,.15,1.55),v(d*2.6,.35,2),v(d*1.5,-.15,1.4)]
   const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute([0,1,2,0,2,3,0,3,4,0,4,5].flatMap(i=>points[i].toArray()),3));g.computeVertexNormals()
   const membrane=mesh(g,0x984c43);membrane.material.side=THREE.DoubleSide;w.add(membrane)
   for(const end of points.slice(1))w.add(joint(points[0],end,.15,.045,scale))
   w.add(joint(points[1],points[2],.12,.06,scale))
   this.wings.push(w);this.dragon.add(w)
  }
  this.dragon.add(joint(v(0,1.8,1),v(0,2.8,2.7),.9,.58,scale))
  this.head.position.set(0,2.8,2.7)
  this.head.add(ell(scale,0,0,.35,.84,.65,1.05),ell(scale,0,-.08,1.12,.62,.38,.65))
  this.jaw.position.set(0,-.27,.48);this.jaw.add(ell(0x744b3e,0,-.07,.65,.54,.15,.65));this.head.add(this.jaw)
  for(const d of [-1,1]){
   this.head.add(joint(v(d*.58,.35,0),v(d*.95,1.05,-.45),.23,.025,spine))
   const eye=ell(0xffbb42,d*.68,.17,.62,.14,.12,.22);eye.material.emissive.set(0xff9b2e);eye.material.emissiveIntensity=.8;this.head.add(eye)
   for(let i=0;i<3;i++)this.head.add(joint(v(d*.39,-.19,.68+i*.24),v(d*.39,-.38,.68+i*.24),.075,.01,spine))
  }
  this.dragon.add(this.head)
  this.tail.position.set(0,1.1,-2)
  const pts=[v(0,0,0),v(.2,-.3,-1.1),v(-.2,-.6,-2.2),v(0,-.75,-3.3)]
  for(let i=0;i<pts.length-1;i++)this.tail.add(joint(pts[i],pts[i+1],.65-i*.17,.48-i*.17,scale))
  this.tail.add(joint(pts[3],v(0,-.65,-3.8),.15,.015,spine));this.dragon.add(this.tail)
  for(let i=0;i<7;i++)this.dragon.add(joint(v(0,2.75-i*.07,1-i*.55),v(0,3.3-i*.07,.7-i*.55),.22,.015,spine))
  s.add(this.dragon)
  for(const {m} of this.markers)s.add(m)
  for(const q of FIRE_ZONES){
   const m=new THREE.Mesh(new THREE.PlaneGeometry(q.w,q.d),new THREE.MeshBasicMaterial({color:0xff401a,transparent:true,opacity:.4,depthWrite:false,side:THREE.DoubleSide}))
   m.rotation.x=-Math.PI/2;m.position.set(q.x,.09,q.z);m.visible=false;s.add(m);this.danger.push(m)
  }
  for(let i=0;i<36;i++){const m=mesh(new THREE.IcosahedronGeometry(.26,0),i%3?0xff6622:0xffc449);m.material.emissive.set(0xff5a20);m.material.emissiveIntensity=1;m.visible=false;s.add(m);this.flames.push(m)}
  ctx.players.forEach((p,i)=>{const ch=new three.PartyCharacter(p,i);ch.root.scale.setScalar(.74);s.add(ch.root);this.heroes.set(p.id,ch)})
 }
 update(dt:number,now:number,logic:DragonLogic,over:boolean,hitFlash:number){
  const f=over?null:logic.warningAt(now),b=over?null:logic.breathingAt(now),lit=logic.glowAt(now)
  const fall=logic.defeatedAt===null?0:Math.min(1,(now-logic.defeatedAt)/1.2)
  this.dragon.position.set(now-hitFlash<.16?Math.sin(now*85)*.13:0,-fall*.9,0);this.dragon.rotation.z=fall*1.15
  this.head.rotation.x=f?-.16:Math.sin(now*2)*.045;this.jaw.rotation.x=b?-.46:f?-.17:0
  this.wings.forEach((w,i)=>w.rotation.z=(i===0?-1:1)*(f?.24:Math.sin(now*2.3)*.10))
  this.tail.rotation.y=Math.sin(now*1.7)*.09
  for(const {q,m} of this.markers){const active=q.part===lit&&!over;m.material.color.set(active?0xffd64b:0x779398);m.material.emissive.set(active?0xffd64b:0x42666b);m.material.emissiveIntensity=active?.9+.3*Math.sin(now*7):.25}
  this.danger.forEach((m,i)=>{m.visible=(f??b)?.dir===i;(m.material as THREE.MeshBasicMaterial).opacity=b?.72:.32+.17*Math.sin(now*12)})
  this.flames.forEach((m,i)=>{m.visible=!!b;if(b){const q=FIRE_ZONES[b.dir],k=(i/36+now*2)%1;m.position.set(q.x+Math.sin(i*2.4)*q.w*.43,.3+k*1.4,q.z+Math.cos(i*3.9)*q.d*.44);m.scale.setScalar(.5+k*1.3)}})
  for(const [id,ch] of this.heroes){const h=logic.heroes.get(id)!;ch.root.position.set(h.x,0,h.z);ch.root.rotation.y=Math.atan2(-h.fz,h.fx);ch.setAnimation(fall?'victory':logic.isStunned(id,now)?'hit':now-h.lastAt<.34?'attack':Math.hypot(h.dx,h.dz)>.12?'run':'idle');ch.update(dt)}
  this.engine.render()
 }
 dispose(){this.engine.dispose()}
}
