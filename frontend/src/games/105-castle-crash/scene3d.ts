import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
function mesh(g:THREE.BufferGeometry,c:THREE.ColorRepresentation,x=0,y=0,z=0){
  const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:c,roughness:0.62,flatShading:true}))
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m
}
function box(w:number,h:number,d:number,c:THREE.ColorRepresentation,x=0,y=0,z=0){return mesh(new THREE.BoxGeometry(w,h,d),c,x,y,z)}
function ball(r:number,c:THREE.ColorRepresentation,x=0,y=0,z=0){return mesh(new THREE.SphereGeometry(r,16,10),c,x,y,z)}

const S=0.02
const wx=(x:number)=>(x-960)*S,wz=(y:number)=>(y-540)*S
function camera(){const c=new THREE.OrthographicCamera(-19.2,19.2,10.8,-10.8,0.1,100);c.position.set(0,45,0.001);c.up.set(0,0,-1);c.lookAt(0,0,0);return c}
function ring(r:number,c:THREE.ColorRepresentation){const m=mesh(new THREE.TorusGeometry(r,0.065,6,48),c);m.rotation.x=Math.PI/2;return m}
function floor(x:number,y:number,w:number,h:number,c:THREE.ColorRepresentation){return box(w*S,0.18,h*S,c,wx(x+w/2),-0.06,wz(y+h/2))}
import { STAGE1_BOUNDS,STAGE2_BOUNDS,STAGE3_BOUNDS,RAM_ZONE,GATE_X,BOSS_Y,BOSS_R,type CastleCrashLogic } from './logic'
type Item={x:number;y:number}
export class CastleScene{
  readonly engine:three.PartyThreeEngine
  private cam=camera()
  private stages:THREE.Group[]=[]
  private ram=new THREE.Group()
  private gate:THREE.Mesh
  private gateCracks=[new THREE.Group(),new THREE.Group()]
  private boss=new THREE.Group()
  private chars=new Map<string,three.PartyCharacter>()
  private keys:THREE.Group[]=[]
  private arrows:THREE.Group[]=[]
  private bombs:THREE.Group[]=[]
  private fire:THREE.Mesh[]=[]
  constructor(ctx:GameContext){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0x38285d,skyBottom:0x201631})
    this.engine.canvas.dataset.testid='castle-crash-3d'
    const s=this.engine.scene
    const bounds=[STAGE1_BOUNDS,STAGE2_BOUNDS,STAGE3_BOUNDS]
    bounds.forEach((b,i)=>{
      const g=new THREE.Group();s.add(g);this.stages.push(g)
      const background=floor(0,0,1920,1080,[0x2e215c,0x1f365c,0x291042][i])
      background.position.y=-0.29
      g.add(background,floor(b.left,b.top,b.right-b.left,b.bottom-b.top,[0x514a70,0x546a83,0x46305f][i]))
      for(let x=b.left+100;x<b.right;x+=140)g.add(box(0.024,0.02,(b.bottom-b.top)*S,0x9a92a8,wx(x),0.06,wz((b.top+b.bottom)/2)))
      for(let y=b.top+80;y<b.bottom;y+=100)g.add(box((b.right-b.left)*S,0.02,0.024,0x9a92a8,wx((b.left+b.right)/2),0.06,wz(y)))
    })
    const a=this.stages[0];a.add(box(290*S,1.6,815*S,0x68617f,wx(GATE_X+145),0.8,wz(582)))
    for(let y=195;y<940;y+=110)a.add(box(50*S,0.7,66*S,0x9590a9,wx(GATE_X+260),1.8,wz(y+33)))
    this.gate=box(195*S,0.30,445*S,0x8e582e,wx(GATE_X+90),1.78,wz(577));a.add(this.gate)
    for(const y of [435,565,695])a.add(box(190*S,0.10,24*S,0x414956,wx(GATE_X+90),1.99,wz(y+12)))
    // 固定裂紋幾何：依原 HUD 的 75%/40% HP 門檻顯示，不改傷害判定。
    const crack=(group:THREE.Group,points:number[][])=>{
      for(let i=1;i<points.length;i++){
        const [x0,y0]=points[i-1],[x1,y1]=points[i]
        const dx=x1-x0,dy=y1-y0
        const m=box(Math.hypot(dx,dy)*S+0.025,0.025,0.10,0x27160f,wx(GATE_X+(x0+x1)/2),2.065,wz((y0+y1)/2))
        m.rotation.y=-Math.atan2(dy,dx);m.castShadow=false;group.add(m)
      }
    }
    crack(this.gateCracks[0],[[40,480],[95,535],[70,595]])
    crack(this.gateCracks[1],[[125,430],[155,560],[110,660]])
    this.gateCracks.forEach(g=>{g.visible=false;a.add(g)})
    this.ram.add(box(265*S,0.9,1.04,0xa66c37,0,0.82),box(1.12,1.1,1.44,0xc5ccd5,2.65,0.82))
    for(const x of [-1.65,0.35])this.ram.add(box(0.32,1.05,1.18,0x596574,x,0.82))
    a.add(this.ram)
    const b=this.stages[1];b.add(box(3.2,1.45,16.3,0x394963,wx(STAGE2_BOUNDS.right+96),0.7,wz(582)))
    for(let y=240;y<930;y+=105)b.add(box(0.6,0.11,0.65,0x19253b,wx(STAGE2_BOUNDS.right+42),1.45,wz(y)))
    const c=this.stages[2],dais=floor(110,160,1700,170,0x6b387f),carpet=floor(830,STAGE3_BOUNDS.top,260,STAGE3_BOUNDS.bottom-STAGE3_BOUNDS.top,0x7c3749)
    // 避免地毯與石磚同平面 Z-fighting。
    carpet.position.y=-0.025;c.add(dais,carpet)
    // 重製：威嚴暗黑魔鎧魔王（黑金盔甲、巨型魔角皇冠、燃燒披風、發光赤眼、巨劍）
    const r = BOSS_R * S
    const armorMat = new THREE.MeshStandardMaterial({ color: 0x261a3b, roughness: 0.32, metalness: 0.55 })
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xb45309, emissiveIntensity: 0.35, roughness: 0.25, metalness: 0.75 })
    const capeMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, emissive: 0x450a0a, emissiveIntensity: 0.35, roughness: 0.6 })
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0xff4d6d, emissive: 0xff1e42, emissiveIntensity: 1.4, roughness: 0.15 })
    const coreMat = new THREE.MeshStandardMaterial({ color: 0xc084fc, emissive: 0x9333ea, emissiveIntensity: 1.1, roughness: 0.2 })

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r * 0.92, 1.55, 12), armorMat)
    torso.position.set(0, 0.95, 0)
    const chestGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), coreMat)
    chestGem.position.set(0, 1.05, 0.82)
    const cape = new THREE.Mesh(new THREE.BoxGeometry(r * 1.9, 1.35, 0.22), capeMat)
    cape.position.set(0, 0.85, -0.92)
    const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.76, 0.9, 10), armorMat)
    helm.position.set(0, 2.05, -0.1)
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.1, 8, 20), trimMat)
    crown.rotation.x = Math.PI / 2
    crown.position.set(0, 2.48, -0.1)
    this.boss.add(torso, chestGem, cape, helm, crown)

    for (const d of [-1, 1]) {
      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.76, 12, 10), armorMat)
      pauldron.scale.set(1.15, 0.72, 0.95)
      pauldron.position.set(d * 1.32, 1.42, 0)
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.78, 8), trimMat)
      spike.position.set(d * 1.72, 1.78, 0)
      spike.rotation.z = -d * 0.65
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 1.05, 10), armorMat)
      arm.position.set(d * 1.48, 0.75, 0.35)
      arm.rotation.x = 0.55
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.15, 8), trimMat)
      horn.position.set(d * 0.62, 2.75, -0.15)
      horn.rotation.z = -d * 0.48
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), eyeMat)
      eye.position.set(d * 0.28, 2.1, 0.62)
      this.boss.add(pauldron, spike, arm, horn, eye)
    }
    // 右手烈焰魔劍
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 2.1), coreMat)
    blade.position.set(1.58, 0.62, 1.55)
    this.boss.add(blade)
    c.add(this.boss)
    ctx.players.forEach((p,i)=>{const ch=new three.PartyCharacter(p,i);ch.setLabelVisible(false);ch.root.scale.setScalar(0.55);s.add(ch.root);this.chars.set(p.id,ch)})
  }
  private pool<T extends THREE.Object3D,U extends Item>(views:T[],items:U[],make:()=>T,update:(v:T,item:U)=>void){
    while(views.length<items.length){const v=make();this.engine.scene.add(v);views.push(v)}
    views.forEach((v,i)=>{const item=items[i];v.visible=!!item;if(item)update(v,item)})
  }
  update(dt:number,now:number,L:CastleCrashLogic){
    this.stages.forEach((g,i)=>{g.visible=L.stage===i+1})
    this.ram.position.set(wx(RAM_ZONE.x+70+132.5+Math.sin(L.ramSwing*Math.PI)*95),0,wz(RAM_ZONE.y+RAM_ZONE.h/2))
    const gateRatio=L.gateHp/L.gateMaxHp
    ;(this.gate.material as THREE.MeshStandardMaterial).color.set(gateRatio<0.4?0x4d3024:0x8e582e)
    this.gateCracks[0].visible=gateRatio<0.75
    this.gateCracks[1].visible=gateRatio<0.4
    this.boss.position.set(wx(L.bossX),0.13,wz(BOSS_Y));this.boss.rotation.y=Math.sin(now*2)*0.12
    this.boss.scale.setScalar(L.bossHitFlash>0.1?0.93:1)
    this.chars.forEach((ch,id)=>{const p=L.players.get(id)!;ch.root.position.set(wx(p.body.x),0.15,wz(p.body.y));ch.setFacing(Math.atan2(p.facingX,p.facingY));ch.root.visible=!p.disconnected||Math.floor(now*4)%2===0
      ch.setAnimation(p.stunLeft>0?'hit':p.ramFlash>0?'attack':Math.hypot(p.body.vx,p.body.vy)>25?'run':'idle');ch.update(dt)})
    this.pool(this.keys,L.stage===2?L.keys:[],()=>{const g=new THREE.Group(),r=ring(0.22,0xffd23f);r.position.x=-0.23;g.add(r,box(0.6,0.13,0.15,0xffd23f,0.12),box(0.13,0.13,0.28,0xffd23f,0.35,0,0.12));return g},(v,k)=>{v.position.set(wx(k.x),0.3+Math.sin(k.bobPhase)*0.10,wz(k.y));v.rotation.y=now*2})
    this.pool(this.arrows,L.stage===2?L.arrows:[],()=>{const g=new THREE.Group();g.add(box(1,0.09,0.09,0xf8d5a3));const m=mesh(new THREE.ConeGeometry(0.12,0.30,6),0xe2e8f0,-0.5);m.rotation.z=Math.PI/2;g.add(m,box(0.18,0.06,0.25,0xff4d4d,0.48));return g},(v,a)=>{v.position.set(wx(a.x),0.24,wz(a.y));v.scale.x=a.length*S})
    this.pool(this.bombs,L.stage===3?L.bombs:[],()=>{const g=new THREE.Group();g.add(ball(0.56,0x273345,0,0.56),box(0.08,0.24,0.08,0xe2c18a,0,1.12),ball(0.11,0xff9f1c,0,1.25));return g},(v,b)=>{v.position.set(wx(b.x),0.1,wz(b.y));v.rotation.y=now*3})
    this.pool(this.fire,L.stage===3?L.fireballs:[],()=>ball(1,0xff782d),(v,f)=>{v.position.set(wx(f.x),0.35,wz(f.y));v.scale.setScalar(f.r*S);(v.material as THREE.MeshStandardMaterial).emissive.set(0xff7620)})
    this.engine.renderer?.render(this.engine.scene,this.cam)
  }
  dispose(){this.engine.dispose()}
}
