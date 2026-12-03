import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'

function mesh(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, x=0,y=0,z=0) {
  const m=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:0.56,flatShading:true}))
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true
  return m
}
function box(w:number,h:number,d:number,color:THREE.ColorRepresentation,x=0,y=0,z=0){
  return mesh(new THREE.BoxGeometry(w,h,d),color,x,y,z)
}

const S=0.02
const wx=(x:number)=>(x-960)*S
const wz=(y:number)=>(y-540)*S
function topCamera(){
  const c=new THREE.OrthographicCamera(-19.2,19.2,10.8,-10.8,0.1,100)
  c.position.set(0,45,0.001);c.up.set(0,0,-1);c.lookAt(0,0,0);return c
}
import { ARENA,BEAM_R,RUNNER_R,UFO_R,type UfoCatchLogic } from './logic'

// 原邏輯以角色中心距離 < BEAM_R + RUNNER_R * 0.3 判定捕捉。
export const CAPTURE_RADIUS = (BEAM_R + RUNNER_R * 0.3) * S
const BEAM_HEIGHT = 2.5
const CRAFT_OFFSET_Z = -1.8
export function createBeamGeometry(){
  const geo = new THREE.CylinderGeometry(0.45,CAPTURE_RADIUS,BEAM_HEIGHT,48,1,true)
  geo.translate(0,BEAM_HEIGHT/2,0)
  const pos=geo.getAttribute('position')
  for(let i=0;i<pos.count;i++){
    const fraction=pos.getY(i)/BEAM_HEIGHT
    pos.setZ(i,pos.getZ(i)+fraction*CRAFT_OFFSET_Z)
  }
  pos.needsUpdate=true
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return geo
}

/** 光束沿高度偏移而非整體旋轉，底部保持與捕捉判定同心的正圓。 */
export class UfoScene {
  readonly engine:three.PartyThreeEngine
  private camera=topCamera()
  private chars=new Map<string,three.PartyCharacter>()
  private craft=new THREE.Group()
  private dome:THREE.Mesh
  private lights:THREE.Mesh[]=[]
  private ring:THREE.Mesh
  private beamRoot=new THREE.Group()
  private pulses:THREE.Mesh[]=[]
  constructor(private ctx:GameContext,flowers:{x:number;y:number;c:string}[]){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0x201754,skyBottom:0x31256d})
    this.engine.canvas.dataset.testid='ufo-catch-3d'
    const scene=this.engine.scene
    scene.add(box(40,0.45,23,0x30285c,0,-0.55))
    const w=ARENA.right-ARENA.left,h=ARENA.bottom-ARENA.top
    const x=wx((ARENA.left+ARENA.right)/2),z=wz((ARENA.top+ARENA.bottom)/2)
    scene.add(box(w*S+0.4,0.30,h*S+0.4,0x8c6339,x,-0.15,z))
    for(let k=0;k<Math.ceil(w/120);k++){
      const left=ARENA.left+k*120,ww=Math.min(120,ARENA.right-left)
      scene.add(box(ww*S,0.12,h*S,k%2?0x66bd59:0x80ce66,wx(left+ww/2),0.03,z))
    }
    for(const radius of [90,200,320]){
      const ring=mesh(new THREE.TorusGeometry(radius*S,0.06,6,64),0xc4e59b,x,0.12,z)
      ring.rotation.x=Math.PI/2;scene.add(ring)
    }
    flowers.forEach(f=>{
      const g=new THREE.Group();g.position.set(wx(f.x),0.13,wz(f.y))
      for(let k=0;k<5;k++){const a=k*Math.PI*2/5;g.add(mesh(new THREE.SphereGeometry(0.075,6,5),f.c,Math.cos(a)*0.09,0,Math.sin(a)*0.09))}
      g.add(mesh(new THREE.SphereGeometry(0.06,6,5),0xffc34b,0,0.03));scene.add(g)
    })
    scene.add(box(5.4,0.24,h*S,0x4d477a,wx(1755),0,z))
    ctx.players.forEach((p,i)=>{
      const ch=new three.PartyCharacter(p,i);ch.root.scale.setScalar(0.58);ch.setLabelVisible(false);ch.root.visible=false
      scene.add(ch.root);this.chars.set(p.id,ch)
    })
    const radius=UFO_R*S
    const saucer=mesh(new THREE.SphereGeometry(radius*1.14,24,12),0xaab9ce)
    saucer.scale.y=0.29;this.craft.add(saucer)
    const edge=mesh(new THREE.TorusGeometry(radius*1.05,0.09,8,40),0xe3edf9,0,0.05)
    edge.rotation.x=Math.PI/2;this.craft.add(edge)
    this.dome=mesh(new THREE.SphereGeometry(radius*0.54,20,12),0x4cc9f0,0,0.25)
    this.dome.scale.y=0.78;this.craft.add(this.dome)
    for(let k=0;k<8;k++){
      const a=k*Math.PI/4,b=mesh(new THREE.SphereGeometry(0.105,8,6),k%2?0xffd166:0xff5ca8,Math.cos(a)*radius,0.12,Math.sin(a)*radius)
      this.craft.add(b);this.lights.push(b)
    }
    scene.add(this.craft)
    this.ring=new THREE.Mesh(new THREE.TorusGeometry(CAPTURE_RADIUS,0.047,8,60),new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0.65,depthWrite:false}))
    this.ring.rotation.x=Math.PI/2;scene.add(this.ring)
    const beam=new THREE.Mesh(createBeamGeometry(),new THREE.MeshBasicMaterial({color:0xd5ff81,transparent:true,opacity:0.16,side:THREE.DoubleSide,depthWrite:false}))
    this.beamRoot.add(beam)
    for(let k=0;k<3;k++){
      const r=new THREE.Mesh(new THREE.TorusGeometry(1,0.025,6,40),new THREE.MeshBasicMaterial({color:0xe8ffb2,transparent:true,opacity:0.75,depthWrite:false}))
      r.rotation.x=Math.PI/2;this.beamRoot.add(r);this.pulses.push(r)
    }
    scene.add(this.beamRoot)
  }
  update(dt:number,now:number,logic:UfoCatchLogic){
    const hunter=logic.hunterId(),active=!!logic.segment,beam=active&&logic.beamActive(now)
    this.chars.forEach((ch,id)=>{
      const r=logic.runners.get(id)
      ch.root.visible=!!r&&r.caughtAt===null
      if(!r||!ch.root.visible)return
      ch.root.position.set(wx(r.x),0.18,wz(r.y))
      const speed=Math.hypot(r.vx,r.vy)
      if(speed>5)ch.setFacing(Math.atan2(r.vx,r.vy))
      ch.setAnimation(speed>30?'run':'idle',Math.max(0.8,speed/220));ch.update(dt)
    })
    const x=wx(logic.ufo.x),z=wz(logic.ufo.y)
    this.craft.visible=active;this.ring.visible=active;this.beamRoot.visible=beam
    this.craft.position.set(x,3.1+0.15*Math.sin(now*3),z+CRAFT_OFFSET_Z)
    this.craft.rotation.y=now*1.6
    const color=hunter?this.ctx.player(hunter)?.hex:undefined
    ;(this.dome.material as THREE.MeshStandardMaterial).color.set(color??'#4cc9f0')
    this.lights.forEach((m,k)=>{
      const mat=m.material as THREE.MeshStandardMaterial
      mat.emissive.copy(mat.color);mat.emissiveIntensity=0.4+0.7*Math.abs(Math.sin(now*5+k))
    })
    this.ring.position.set(x,0.17,z)
    const rm=this.ring.material as THREE.MeshBasicMaterial
    rm.color.set(beam?0xe8ff9e:0xffffff);rm.opacity=beam?1:0.65
    this.beamRoot.position.set(x,0.18,z)
    // 只沿高度縮放，讓上端貼齊飛碟；底部半徑及位置不變。
    this.beamRoot.scale.y=(this.craft.position.y-0.18)/BEAM_HEIGHT
    this.pulses.forEach((p,k)=>{
      const f=(now*2+k/3)%1
      p.position.set(0,f*BEAM_HEIGHT,f*CRAFT_OFFSET_Z)
      p.scale.setScalar((1-f)*CAPTURE_RADIUS+f*0.45)
    })
    this.engine.renderer?.render(this.engine.scene,this.camera)
  }
  dispose(){this.engine.dispose()}
}
