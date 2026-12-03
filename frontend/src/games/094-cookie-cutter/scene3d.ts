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
import { CUTS,chord,type Pt,type CookieLogic,type CutOutcome } from './logic'
const CX=960,CY=590,CR=420
const pos=(p:Pt)=>({x:wx(CX+(p.x-0.5)*CR*2),z:wz(CY+(p.y-0.5)*CR*2)})
type Phase='wait'|'intro'|'move'|'cut'|'reveal'|'done'

/** 正投影對齊觸控板座標。餅乾、巧克力及動物使用立體模型，切割規則仍由 CookieLogic 決定。 */
export class CookieScene {
  readonly engine:three.PartyThreeEngine
  private camera=topCamera()
  private chars=new Map<string,three.PartyCharacter>()
  private grooves:THREE.Mesh[]=[]
  private knife:THREE.Group
  private previous=new Map<string,Pt>()
  constructor(ctx:GameContext,chips:Pt[]){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0xffe3c2,skyBottom:0xf4b67a})
    this.engine.canvas.dataset.testid='cookie-cutter-3d'
    const scene=this.engine.scene
    scene.add(box(40,0.45,23,0xffedd5,0,-0.45))
    for(let x=0;x<1920;x+=120)scene.add(box(1.2,0.022,22,0xefb7a8,wx(x+30),-0.20))
    for(let y=0;y<1080;y+=120)scene.add(box(39,0.022,1.2,0xf2c3ac,0,-0.17,wz(y+30)))
    scene.add(mesh(new THREE.CylinderGeometry(CR*S+0.25,CR*S+0.35,0.28,80),0xf8f4eb,0,0.04,wz(CY)))
    scene.add(mesh(new THREE.CylinderGeometry(CR*S,CR*S-0.18,0.55,80),0xb96a2e,0,0.37,wz(CY)))
    scene.add(mesh(new THREE.CylinderGeometry(CR*S-0.07,CR*S,0.16,80),0xe5ad60,0,0.71,wz(CY)))
    chips.forEach((p,i)=>{
      const v=pos(p),chip=mesh(new THREE.DodecahedronGeometry(0.31,0),i%2?0x5a2f19:0x713c21,v.x,0.82,v.z)
      chip.scale.set(1,0.42,0.76);chip.rotation.y=i*1.91;scene.add(chip)
    })
    for(let i=0;i<CUTS;i++){
      const g=box(1,0.025,0.16,0x603314,0,0.81)
      g.visible=false;scene.add(g);this.grooves.push(g)
    }
    ctx.players.forEach((p,i)=>{
      const ch=new three.PartyCharacter(p,i);ch.root.scale.setScalar(0.62);ch.setLabelVisible(false);ch.root.visible=false
      scene.add(ch.root);this.chars.set(p.id,ch)
    })
    this.knife=new THREE.Group()
    const blade=mesh(new THREE.BoxGeometry(0.85,0.07,0.27),0xcbd5e1,0.35,0.04)
    const handle=box(0.48,0.15,0.30,0x594036,-0.31,0.02)
    this.knife.add(blade,handle);scene.add(this.knife);this.knife.visible=false
  }
  update(dt:number,phase:Phase,logic:CookieLogic,shown:Record<string,Pt>,cuts:[Pt,Pt][],last:CutOutcome|null,dragStart:Pt|null,dragCur:Pt|null){
    this.grooves.forEach((g,i)=>{
      const line=cuts[i],c=line?chord(line[0],line[1]):null
      g.visible=!!c;if(!c)return
      const a=pos(c[0]),b=pos(c[1])
      g.position.set((a.x+b.x)/2,0.815,(a.z+b.z)/2)
      g.scale.x=Math.hypot(b.x-a.x,b.z-a.z);g.rotation.y=-Math.atan2(b.z-a.z,b.x-a.x)
    })
    this.chars.forEach((ch,id)=>{
      const p=shown[id]
      const alive=logic.alive.has(id),justOut=phase==='reveal'&&!!last?.out.includes(id)
      ch.root.visible=!!p&&(alive||justOut)
      if(!p||!ch.root.visible){this.previous.delete(id);return}
      const v=pos(p),prev=this.previous.get(id)
      const dx=prev?p.x-prev.x:0,dy=prev?p.y-prev.y:0
      ch.root.position.set(v.x,0.80,v.z)
      if(Math.hypot(dx,dy)>0.0003)ch.setFacing(Math.atan2(dx,dy))
      ch.setAnimation(justOut?'hit':phase==='reveal'?'victory':phase==='move'&&Math.hypot(dx,dy)>0.0003?'run':'idle')
      ch.update(dt);this.previous.set(id,{...p})
    })
    this.knife.visible=phase==='cut'&&!!dragStart&&!!dragCur
    if(this.knife.visible&&dragStart&&dragCur){
      const a=pos(dragStart),b=pos(dragCur)
      this.knife.position.set(b.x,1.35,b.z);this.knife.rotation.y=-Math.atan2(b.z-a.z,b.x-a.x)
    }
    this.engine.renderer?.render(this.engine.scene,this.camera)
  }
  dispose(){this.engine.dispose()}
}
