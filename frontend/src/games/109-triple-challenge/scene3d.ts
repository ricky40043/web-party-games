import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
function mesh(g:THREE.BufferGeometry,c:THREE.ColorRepresentation,x=0,y=0,z=0){
  const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:c,roughness:0.58,flatShading:true}))
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m
}
function box(w:number,h:number,d:number,c:THREE.ColorRepresentation,x=0,y=0,z=0){return mesh(new THREE.BoxGeometry(w,h,d),c,x,y,z)}
function ball(r:number,c:THREE.ColorRepresentation,x=0,y=0,z=0){return mesh(new THREE.SphereGeometry(r,16,10),c,x,y,z)}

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
  private cards:THREE.Mesh[]=[]
  private estimate=new THREE.Group()
  private dots:THREE.Mesh[]=[]
  private chars=new Map<string,three.PartyCharacter>()
  constructor(ctx:GameContext){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0xffe29a,skyBottom:0xff9a8b})
    this.engine.canvas.dataset.testid='triple-challenge-3d'
    const s=this.engine.scene;this.backdrop=box(20,11,0.3,0xf5ce9e,0,0,-2);s.add(this.backdrop)
    for(let i=0;i<12;i++)s.add(box(0.08,11,0.1,0xffffff,-9.4+i*1.7,0,-1.7))
    const rim=mesh(new THREE.CylinderGeometry(2.18,2.18,0.32,64),0xffffff,0,py(480),0);rim.rotation.x=Math.PI/2;this.reaction.add(rim)
    // Unlit flat front face: do not change the four cue colors with lighting or tone mapping.
    this.light=new THREE.Mesh(new THREE.CylinderGeometry(2.10,2.10,0.06,64),new THREE.MeshBasicMaterial({color:'#8d8d9a',toneMapped:false}));this.light.rotation.x=Math.PI/2;this.light.position.set(0,py(480),0.20);this.reaction.add(this.light);s.add(this.reaction)
    const x0=960-(SEQ_LEN*230+(SEQ_LEN-1)*40)/2
    for(let i=0;i<SEQ_LEN;i++){const m=box(2.3,3,0.36,0xffffff,px(x0+i*270+115),py(450),0.12);this.cards.push(m);s.add(m)}
    this.estimate.add(box(10.12,4.32,0.28,0x34286b,0,py(440),0),box(10,4.2,0.16,0xfffdf5,0,py(440),0.20));s.add(this.estimate)
    const n=ctx.players.length,slot=Math.min(230,1840/Math.max(1,n))
    ctx.players.forEach((p,i)=>{const x=960-slot*n/2+slot*(i+0.5),ch=new three.PartyCharacter(p,i);ch.setLabelVisible(false);ch.root.scale.setScalar(Math.min(0.48,slot/250));ch.root.position.set(px(x),py(945),0.7);s.add(ch.root);this.chars.set(p.id,ch)})
  }
  update(dt:number,now:number,L:TripleLogic){
    const active=L.phase==='stage',s=L.stage,t=now-stageStart(Math.max(0,L.index))
    ;(this.backdrop.material as THREE.MeshStandardMaterial).color.set([0xf5ce9e,0xb6d7f6,0xc3eab0][Math.max(0,L.index)]??0xf5ce9e)
    this.reaction.visible=active&&s instanceof ReactionStage
    if(s instanceof ReactionStage){this.light.material.color.set(s.phase==='wait'?'#8d8d9a':COLORS.find(c=>c.id===s.color)!.hex);this.reaction.scale.setScalar(1)}
    this.cards.forEach(m=>{m.visible=active&&s instanceof MemoryStage;if(s instanceof MemoryStage)(m.material as THREE.MeshStandardMaterial).color.set(s.phase==='input'?'#5a4bb5':'#ffffff')})
    this.estimate.visible=active&&s instanceof EstimateStage
    if(s instanceof EstimateStage&&active&&(s.dotsVisible(t)||s.phase==='result')){
      while(this.dots.length<s.dots.length){const m=ball(1,palette[this.dots.length%palette.length]);this.estimate.add(m);this.dots.push(m)}
      this.dots.forEach((m,i)=>{const d=s.dots[i];m.visible=!!d;if(d){m.position.set(px(480+d.x*960),py(250+d.y*380),0.38);m.scale.setScalar(0.14*d.r)}})
    }else this.dots.forEach(m=>{m.visible=false})
    this.chars.forEach(ch=>{ch.root.visible=active;ch.setAnimation('idle');ch.update(dt)})
    this.engine.renderer?.render(this.engine.scene,this.cam)
  }
  dispose(){this.engine.dispose()}
}
