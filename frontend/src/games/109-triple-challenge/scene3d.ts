import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
function mesh(g:THREE.BufferGeometry,c:THREE.ColorRepresentation,x=0,y=0,z=0){
  const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:c,roughness:0.58,flatShading:true}))
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m
}
function box(w:number,h:number,d:number,c:THREE.ColorRepresentation,x=0,y=0,z=0){return mesh(new THREE.BoxGeometry(w,h,d),c,x,y,z)}
function flatFace(g:THREE.BufferGeometry,c:THREE.ColorRepresentation){return new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:c,toneMapped:false,fog:false}))}

const px=(x:number)=>(x-960)/100,py=(y:number)=>(540-y)/100
function camera(){const c=new THREE.OrthographicCamera(-9.6,9.6,5.4,-5.4,0.1,100);c.position.set(0,0,30);c.lookAt(0,0,0);return c}
import { ReactionStage,MemoryStage,EstimateStage,COLORS,SEQ_LEN,stageStart,type TripleLogic } from './logic'
const palette=['#ff4d6d','#3a86ff','#2ec27e','#ff8c1a','#9b5de5']
export class TripleScene{
  readonly engine:three.PartyThreeEngine
  private cam=camera()
  private backdrop:THREE.Mesh
  private reaction=new THREE.Group()
  private light:THREE.Mesh<THREE.CylinderGeometry,THREE.MeshBasicMaterial>
  private cards:THREE.Group[]=[]
  private cardFaces:THREE.Mesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>[]=[]
  private estimate=new THREE.Group()
  private dots:THREE.Mesh[]=[]
  private readonly dotGeo=new THREE.CircleGeometry(1,48)
  private readonly dotMaterials=palette.map(color=>new THREE.MeshBasicMaterial({color,toneMapped:false,fog:false}))
  private readonly cardFaceUp=new THREE.MeshBasicMaterial({color:0xffffff,toneMapped:false,fog:false})
  private readonly cardFaceDown=new THREE.MeshBasicMaterial({color:0x5a4bb5,toneMapped:false,fog:false})
  private chars=new Map<string,three.PartyCharacter>()
  constructor(ctx:GameContext){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0xffe29a,skyBottom:0xff9a8b})
    this.engine.canvas.dataset.testid='triple-challenge-3d'
    const s=this.engine.scene;this.backdrop=box(20,11,0.3,0xf5ce9e,0,0,-2);this.backdrop.userData.skipDetailedPbr=true;s.add(this.backdrop) // its colour marks the stage, and the text sits on it
    // Soft confetti shapes around the edge; the middle stays clear for the question.
    const decor=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0.3,toneMapped:false})
    for(const [x,y,r] of [[-8.6,3.2,1.5],[8.7,2.4,1.9],[-8.9,-1.2,1.1],[8.4,-1.6,.9],[-6.9,.9,.45],[6.9,.4,.5],[-7.4,-3.9,.6],[7.6,-4.2,.7]]){
      const m=new THREE.Mesh(r>1?new THREE.RingGeometry(r*.72,r,48):new THREE.CircleGeometry(r,40),decor);m.position.set(x,y,-1.7);s.add(m)
    }
    const rim=mesh(new THREE.CylinderGeometry(2.18,2.18,0.32,64),0xffffff,0,py(480),0);rim.rotation.x=Math.PI/2;this.reaction.add(rim)
    // 題目顏色不受燈光、陰影、霧及色調映射影響，保持原本作答難度。
    this.light=new THREE.Mesh(new THREE.CylinderGeometry(2.10,2.10,0.06,64),new THREE.MeshBasicMaterial({color:'#8d8d9a',toneMapped:false,fog:false}));this.light.rotation.x=Math.PI/2;this.light.position.set(0,py(480),0.20);this.reaction.add(this.light);s.add(this.reaction)
    const x0=960-(SEQ_LEN*230+(SEQ_LEN-1)*40)/2
    const cardFaceGeo=new THREE.PlaneGeometry(2.3,3)
    for(let i=0;i<SEQ_LEN;i++){
      const group=new THREE.Group()
      group.position.set(px(x0+i*270+115),py(450),0.12)
      group.add(box(2.44,3.14,0.36,0x34286b))
      const face=new THREE.Mesh(cardFaceGeo,this.cardFaceUp)
      face.position.z=0.19
      group.add(face);this.cardFaces.push(face);this.cards.push(group);s.add(group)
    }
    this.estimate.add(box(10.12,4.32,0.28,0x34286b,0,py(440),0))
    const panel=flatFace(new THREE.PlaneGeometry(10,4.2),0xfffdf5)
    panel.position.set(0,py(440),0.20)
    this.estimate.add(panel);s.add(this.estimate)
    const n=ctx.players.length,slot=Math.min(230,1840/Math.max(1,n))
    ctx.players.forEach((p,i)=>{const x=960-slot*n/2+slot*(i+0.5),ch=new three.PartyCharacter(p,i);ch.setFacing(0);ch.setLabelVisible(false);ch.root.scale.setScalar(Math.min(0.48,slot/250));ch.root.position.set(px(x),py(945),0.7);s.add(ch.root);this.chars.set(p.id,ch)})
  }
  update(dt:number,now:number,L:TripleLogic){
    const active=L.phase==='stage',s=L.stage,t=now-stageStart(Math.max(0,L.index))
    ;(this.backdrop.material as THREE.MeshStandardMaterial).color.set([0xf5ce9e,0xb6d7f6,0xc3eab0][Math.max(0,L.index)]??0xf5ce9e)
    this.reaction.visible=active&&s instanceof ReactionStage
    if(s instanceof ReactionStage){this.light.material.color.set(s.phase==='wait'?'#8d8d9a':COLORS.find(c=>c.id===s.color)!.hex);const pulse=s.phase==='go'?1+Math.sin(t*30)*0.03:1;this.reaction.scale.set(pulse,pulse,1);this.reaction.position.y=py(480)*(1-pulse)}
    this.cards.forEach((m,i)=>{m.visible=active&&s instanceof MemoryStage;if(s instanceof MemoryStage)this.cardFaces[i].material=s.phase==='input'?this.cardFaceDown:this.cardFaceUp})
    this.estimate.visible=active&&s instanceof EstimateStage
    if(s instanceof EstimateStage&&active&&(s.dotsVisible(t)||s.phase==='result')){
      // 點的中心、半徑、色票與原 Canvas2D 一致；無高光及陰影，避免改變估算難度。
      while(this.dots.length<s.dots.length){
        const m=new THREE.Mesh(this.dotGeo,this.dotMaterials[this.dots.length%palette.length])
        this.estimate.add(m);this.dots.push(m)
      }
      this.dots.forEach((m,i)=>{const d=s.dots[i];m.visible=!!d;if(d){m.position.set(px(480+d.x*960),py(250+d.y*380),0.30+i*0.0002);m.scale.setScalar(0.14*d.r)}})
    }else this.dots.forEach(m=>{m.visible=false})
    this.chars.forEach(ch=>{ch.root.visible=active;ch.setAnimation('idle');ch.update(dt)})
    this.engine.renderer?.render(this.engine.scene,this.cam)
  }
  dispose(){
    if(!this.dots.length)this.dotGeo.dispose()
    this.dotMaterials.forEach((m,i)=>{if(!this.dots.some(d=>d.material===m))this.dotMaterials[i].dispose()})
    if(!this.cardFaces.some(f=>f.material===this.cardFaceUp))this.cardFaceUp.dispose()
    if(!this.cardFaces.some(f=>f.material===this.cardFaceDown))this.cardFaceDown.dispose()
    this.engine.dispose()
  }
}
