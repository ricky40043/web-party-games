import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'

function mesh(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, x=0,y=0,z=0) {
  const m=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:0.58,flatShading:true}))
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true
  return m
}
function box(w:number,h:number,d:number,color:THREE.ColorRepresentation,x=0,y=0,z=0){
  return mesh(new THREE.BoxGeometry(w,h,d),color,x,y,z)
}

const px=(x:number)=>(x-960)/100
const py=(y:number)=>(540-y)/100
/** 一個掩體區（寬 500）裡 n 個人怎麼站：人少就放大，超過 4 人排前後兩排。 */
export function coverLayout(n:number){
  return n<=3?{scale:0.82,cols:3,gap:150}:n===4?{scale:0.7,cols:4,gap:118}:{scale:0.6,cols:4,gap:112}
}
function camera(){
  const c=new THREE.OrthographicCamera(-9.6,9.6,5.4,-5.4,0.1,80)
  c.position.set(0,0,30);c.lookAt(0,0,0);return c
}
import type { RoundOutcome } from './logic'
type Phase='wait'|'intro'|'aim'|'reveal'|'done'
const ZONE=[400,960,1520]
/** 不讀取玩家的 locks；只有正式 reveal 的結果可以顯示躲藏位置。 */
export class SunsetScene {
  readonly engine:three.PartyThreeEngine
  private cam=camera()
  private chars=new Map<string,three.PartyCharacter>()
  private zones:THREE.Mesh[]=[]
  private ball:THREE.Mesh
  private splash:THREE.Mesh[]=[]
  constructor(ctx:GameContext){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0xff7954,skyBottom:0xffd56b})
    this.engine.useFlatBackdrop({theme:'beach',sunset:true,radius:26,ground:0xe8a866,eye:[0,8,26],look:[0,6.5,0]})
    this.engine.canvas.dataset.testid='sunset-standoff-3d'
    const scene=this.engine.scene
    const wall=box(20,6,0.55,0xe1a063,0,-2.8,-1.6);wall.userData.classicOnly=true;scene.add(wall)
    const sun=mesh(new THREE.SphereGeometry(2.1,24,12),0xffdd7a,0,0.6,-2.0)
    ;(sun.material as THREE.MeshStandardMaterial).emissive.set(0xffbb55);(sun.material as THREE.MeshStandardMaterial).emissiveIntensity=0.75;sun.userData.classicOnly=true;scene.add(sun)
    for(let i=0;i<3;i++){
      const x=px(ZONE[i])
      const platform=box(5,4,0.35,0xc9884c,x,py(620),-0.75)
      platform.userData.skipDetailedPbr=true;scene.add(platform);this.zones.push(platform)
      if(i===0){
        scene.add(mesh(new THREE.CapsuleGeometry(0.30,1.55,5,9),0x4ca063,x,py(555),0))
        for(const d of [-1,1]){
          scene.add(box(0.62,0.30,0.40,0x4ca063,x+d*0.48,py(565),0.02))
          scene.add(mesh(new THREE.CapsuleGeometry(0.16,0.56,4,8),0x57aa68,x+d*0.72,py(535),0.02))
        }
      }else if(i===1){
        scene.add(mesh(new THREE.CylinderGeometry(0.70,0.62,1.55,14),0x965737,x,py(560),0))
        for(const y of [-0.54,0.54])scene.add(mesh(new THREE.CylinderGeometry(0.72,0.72,0.12,14),0x646a6a,x,py(560)+y,0))
      }else{
        const rock=mesh(new THREE.DodecahedronGeometry(0.95,0),0x95877e,x,py(560),0);rock.scale.set(1.28,0.84,0.8);scene.add(rock)
      }
      scene.add(box(4.7,0.08,0.18,0xffce91,x,py(760),0.15))
    }
    ctx.players.forEach((p,i)=>{
      const ch=new three.PartyCharacter(p,i);ch.root.scale.setScalar(0.58);ch.setLabelVisible(false);ch.root.visible=false
      scene.add(ch.root);this.chars.set(p.id,ch)
    })
    this.ball=mesh(new THREE.SphereGeometry(0.33,14,10),0x3ab9ff);scene.add(this.ball)
    for(let i=0;i<28;i++){
      const d=mesh(new THREE.SphereGeometry(0.075,7,5),i%2?0x7fdcff:0x3da4f2)
      scene.add(d);this.splash.push(d)
    }
  }
  update(dt:number,now:number,phase:Phase,keeper:string|undefined,aimZone:number,last:RoundOutcome|null,revealAt:number){
    const reveal=phase==='reveal'&&!!last,t=reveal?Math.max(0,Math.min(1,(now-revealAt)/0.5)):0
    this.zones.forEach((v,i)=>{
      const active=i===aimZone||(reveal&&last?.throwSide===i)
      const m=v.material as THREE.MeshStandardMaterial
      m.color.set(active?0xeebd75:0xc9884c);m.emissive.set(active?0x774315:0x000000);m.emissiveIntensity=active?0.5:0
    })
    this.chars.forEach(ch=>{ch.root.visible=false})
    if(keeper&&phase!=='done'){
      const ch=this.chars.get(keeper)
      if(ch){ch.root.visible=true;ch.root.position.set(px(960),py(1045),0.65);ch.root.scale.setScalar(0.88);ch.setFacing(Math.PI);ch.setAnimation(reveal&&t<1?'swing':'idle');ch.update(dt)}
    }
    if(reveal&&last){
      for(let z=0;z<3;z++){
        const ids=Object.keys(last.choices).filter(id=>last.choices[id]===z),{scale,cols,gap}=coverLayout(ids.length)
        ids.forEach((id,i)=>{
          const ch=this.chars.get(id);if(!ch)return
          ch.root.visible=true;ch.root.scale.setScalar(scale);ch.setFacing(0)
          ch.root.position.set(px(ZONE[z]+(i%cols-(Math.min(cols,ids.length-(i<cols?0:cols))-1)/2)*gap),py(ids.length>cols&&i<cols?672:748),i<cols?0.9:1.2)
          ch.setAnimation(t>=1?(last.wet.includes(id)?'hit':'victory'):'idle');ch.update(dt)
        })
      }
      this.ball.visible=t<1
      this.ball.position.set(px(960+(ZONE[last.throwSide]-960)*t),py(900+(640-900)*t-Math.sin(t*Math.PI)*260),1.8)
    }else this.ball.visible=false
    this.splash.forEach((d,i)=>{
      d.visible=reveal&&t>=1&&now-revealAt<1.25
      if(d.visible&&last){const f=Math.max(0,(now-revealAt-0.5)/0.75),a=i*2.399;d.position.set(px(ZONE[last.throwSide])+Math.cos(a)*2.15*f,py(640)+Math.sin(a)*1.5*f,1.6);d.scale.setScalar(Math.max(0.1,1-f))}
    })
    this.engine.renderFlat(this.cam)
  }
  dispose(){this.engine.dispose()}
}
