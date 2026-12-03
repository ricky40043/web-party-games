import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'

function mesh(g:THREE.BufferGeometry,color:THREE.ColorRepresentation,x=0,y=0,z=0){
  const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color,roughness:0.58,flatShading:true}))
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m
}
function box(w:number,h:number,d:number,color:THREE.ColorRepresentation,x=0,y=0,z=0){
  return mesh(new THREE.BoxGeometry(w,h,d),color,x,y,z)
}
function sphere(r:number,color:THREE.ColorRepresentation,x=0,y=0,z=0){
  return mesh(new THREE.SphereGeometry(r,12,8),color,x,y,z)
}

const S=0.02
const wx=(x:number)=>(x-960)*S
const wz=(y:number)=>(y-540)*S
function camera(){
  const c=new THREE.OrthographicCamera(-19.2,19.2,10.8,-10.8,0.1,100)
  c.position.set(0,45,0.001);c.up.set(0,0,-1);c.lookAt(0,0,0);return c
}
import { ARENA,BALL_LIFE,type SnowBrawlLogic } from './logic'
interface FighterView{ch:three.PartyCharacter;king:THREE.Group;ice:THREE.Mesh;ring:THREE.Mesh}
function snowman(){
  const g=new THREE.Group()
  g.add(sphere(0.96,0xf3f9ff,0,0.85),sphere(0.68,0xf9fcff,0,1.95))
  g.add(box(0.90,0.18,0.80,0x283747,0,2.55),box(0.60,0.47,0.55,0x283747,0,2.83))
  const nose=mesh(new THREE.ConeGeometry(0.15,0.55,8),0xff8a28,0,1.94,0.67);nose.rotation.x=Math.PI/2;g.add(nose)
  for(const x of [-0.23,0.23])g.add(sphere(0.075,0x233343,x,2.12,0.59))
  for(const y of [0.75,1.12])g.add(sphere(0.10,0x324456,0,y,0.90))
  for(const d of [-1,1]){const arm=box(0.90,0.09,0.09,0x9b7045,d*1.0,1.3);arm.rotation.z=d*0.35;g.add(arm)}
  return g
}
export class SnowScene{
  readonly engine:three.PartyThreeEngine
  private cam=camera()
  private fighters=new Map<string,FighterView>()
  private balls:THREE.Mesh[]=[]
  constructor(ctx:GameContext){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0xbfe6ff,skyBottom:0xeef8ff})
    this.engine.canvas.dataset.testid='snow-brawl-3d'
    const s=this.engine.scene,w=ARENA.right-ARENA.left,h=ARENA.bottom-ARENA.top
    s.add(box(40,0.35,23,0xc8e0f0,0,-0.45))
    s.add(box(w*S+0.28,0.30,h*S+0.28,0x8fbae0,wx((ARENA.left+ARENA.right)/2),-0.13,wz((ARENA.top+ARENA.bottom)/2)))
    s.add(box(w*S,0.12,h*S,0xf4faff,wx((ARENA.left+ARENA.right)/2),0.04,wz((ARENA.top+ARENA.bottom)/2)))
    for(let i=0;i<14;i++){
      const m=sphere(1.3,0xd9ebf7,wx(160+(i*263)%1600),0.10,wz(220+(i*377)%760))
      m.scale.set(1,0.035,0.40);s.add(m)
    }
    for(const [x,y] of [[110,170],[1810,170],[110,1000],[1810,1000]]){
      const g=new THREE.Group();g.position.set(wx(x),0.12,wz(y))
      g.add(box(0.17,0.5,0.17,0x8b6846,0,0.25))
      for(let j=0;j<3;j++)g.add(mesh(new THREE.ConeGeometry(0.72-j*0.16,0.9,8),j%2?0x78b4a3:0x3c8d79,0,0.65+j*0.46))
      g.add(mesh(new THREE.ConeGeometry(0.38,0.42,8),0xf4faff,0,1.92));s.add(g)
    }
    ctx.players.forEach((p,i)=>{
      const ch=new three.PartyCharacter(p,i);ch.setLabelVisible(false);ch.root.scale.setScalar(0.65);s.add(ch.root)
      const king=snowman();s.add(king)
      const ice=box(1.3,1.2,1.3,0x9ddbf3);s.add(ice)
      const ring=mesh(new THREE.TorusGeometry(1,0.06,6,28),p.hex);ring.rotation.x=Math.PI/2;s.add(ring)
      this.fighters.set(p.id,{ch,king,ice,ring})
    })
  }
  update(dt:number,now:number,logic:SnowBrawlLogic){
    this.fighters.forEach((v,id)=>{
      const f=logic.fighter(id)
      v.ch.root.visible=!!f&&f.alive&&!f.king;v.king.visible=!!f&&f.alive&&f.king
      v.ice.visible=!!f&&!f.alive;v.ring.visible=!!f&&f.alive
      if(!f)return
      const x=wx(f.x),z=wz(f.y),face=Math.atan2(f.faceX,f.faceY),speed=Math.hypot(f.vx,f.vy)
      v.ch.root.position.set(x,0.12,z);v.ch.setFacing(face)
      v.ch.setAnimation(now-f.hitAt<0.25?'hit':speed>30?'run':'idle');v.ch.update(dt)
      v.king.position.set(x,0.12,z);v.king.rotation.y=face;v.king.scale.setScalar(now-f.hitAt<0.15?0.92:1)
      v.ice.position.set(x,0.7,z);v.ice.scale.setScalar(f.king?1.7:1)
      v.ring.position.set(x,0.14,z);v.ring.scale.setScalar(f.r*S)
    })
    while(this.balls.length<logic.balls.length){const b=sphere(1,0xffffff);this.engine.scene.add(b);this.balls.push(b)}
    this.balls.forEach((m,i)=>{
      const b=logic.balls[i];m.visible=!!b;if(!b)return
      m.position.set(wx(b.x),0.34,wz(b.y));m.scale.setScalar(b.r*S*(now-b.born>BALL_LIFE-0.25?0.82:1))
      ;(m.material as THREE.MeshStandardMaterial).color.set(b.fromKing?0xc6e4fa:0xffffff)
      m.rotation.x=now*7;m.rotation.z=now*5
    })
    this.engine.renderer?.render(this.engine.scene,this.cam)
  }
  dispose(){this.engine.dispose()}
}
